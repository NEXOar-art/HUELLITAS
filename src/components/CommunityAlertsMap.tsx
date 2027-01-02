import { doc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BellRing,
  Camera,
  Cat,
  CheckCircle2,
  Dog,
  Loader2,
  LocateFixed,
  MapPin,
  MessageCircle,
  Radio,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../lib/firebase';
import {
  forwardGeocodeAddress,
  GeocodedPlace,
  reverseGeocodeAddress,
} from '../lib/geocoding';
import {
  captureHighAccuracyPosition,
  MAX_GPS_ACCURACY_METERS,
} from '../lib/geolocation';
import {
  cacheCommunityPhoto,
  getCachedCommunityPhoto,
  resolveCommunityPhotoUrl,
} from '../lib/storage';
import {
  clampString,
  DEFAULT_MAP_CENTER,
  formatRelativeDate,
  generateSecureRoomId,
  sanitizePhoneForWhatsApp,
} from '../lib/utils';
import {
  CommunityEvent,
  CommunityEventType,
  FIELD_LIMITS,
  OTHER_PET_QUICK_LABELS,
  Pet,
  PetSpecies,
  SPECIES_LABELS,
} from '../types';
import { CameraCaptureModal } from './CameraCaptureModal';
import { DeviceLocationPin, HuellitasMap, MapMarkerItem } from './HuellitasMap';
import { PawMark } from './PawMark';
import { SafeImage } from './SafeImage';

interface CommunityAlertsMapProps {
  lostPets: Pet[];
  loading: boolean;
  communityEvents: CommunityEvent[];
  loadingEvents?: boolean;
  isSignedIn: boolean;
  emailVerified?: boolean;
  currentUserUid?: string;
  currentUserName?: string;
  isAdmin?: boolean;
  onOpenPetCard: (petCode: string) => void;
  onOpenAuth?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  title?: string;
  subtitle?: string;
  compact?: boolean;
  id?: string;
}

type FeedFilter = 'all' | 'perro' | 'gato' | 'otro';

type GpsStatus =
  | 'idle'
  | 'locating'
  | 'locked'
  | 'manual'
  | 'needs_manual';

interface EventLocationState {
  lat: number;
  lng: number;
  accuracyMeters: number;
  addressLabel: string;
}

export function CommunityAlertsMap({
  lostPets,
  loading,
  communityEvents,
  loadingEvents = false,
  isSignedIn,
  emailVerified = false,
  currentUserUid = '',
  currentUserName = '',
  isAdmin = false,
  onOpenPetCard,
  onOpenAuth,
  onNotify,
  title = 'Mapa comunitario de alertas activas',
  subtitle,
  compact = false,
  id,
}: CommunityAlertsMapProps) {
  const [speciesFilter, setSpeciesFilter] = useState<FeedFilter>('all');
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [eventPhotos, setEventPhotos] = useState<Record<string, string>>({});
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; caption: string } | null>(null);
  const [resolvingEventId, setResolvingEventId] = useState<string | null>(null);

  // 1-click publish state
  const [pendingType, setPendingType] = useState<CommunityEventType | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [customLabel, setCustomLabel] = useState('');
  const [note, setNote] = useState('');
  const [publishing, setPublishing] = useState(false);

  // GPS + desktop fallback picker state
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [gpsMessage, setGpsMessage] = useState('');
  const [location, setLocation] = useState<EventLocationState | null>(null);
  const [pickerCenter, setPickerCenter] = useState<{ lat: number; lng: number }>(
    DEFAULT_MAP_CENTER
  );
  const [addressQuery, setAddressQuery] = useState('');
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [addressResults, setAddressResults] = useState<GeocodedPlace[]>([]);
  const gpsAbortRef = useRef<AbortController | null>(null);
  const deviceGpsAbortRef = useRef<AbortController | null>(null);
  const justCapturedRef = useRef(false);

  // Explicit "Mi ubicación" device pin shown right on the map
  const [deviceLocation, setDeviceLocation] = useState<
    (DeviceLocationPin & { timestamp: number }) | null
  >(null);
  const [locatingDevice, setLocatingDevice] = useState(false);
  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  // Lazily resolve & cache sighting photos for active public community events
  useEffect(() => {
    let cancelled = false;
    const toFetch: CommunityEvent[] = [];
    const hydrated: Record<string, string> = {};

    communityEvents.forEach((ev) => {
      if (!ev.hasPhoto || !ev.photoId) return;
      if (eventPhotos[ev.id]) return;
      const cached = getCachedCommunityPhoto(ev.photoId);
      if (cached) {
        hydrated[ev.id] = cached;
      } else {
        toFetch.push(ev);
      }
    });

    if (Object.keys(hydrated).length > 0) {
      setEventPhotos((prev) => ({ ...prev, ...hydrated }));
    }

    if (toFetch.length === 0) return;

    (async () => {
      for (const ev of toFetch) {
        if (cancelled) break;
        const url = await resolveCommunityPhotoUrl(ev.photoId);
        if (cancelled || !url) continue;
        setEventPhotos((prev) => (prev[ev.id] ? prev : { ...prev, [ev.id]: url }));
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communityEvents]);

  // Cleanup any in-flight GPS watcher on unmount
  useEffect(() => {
    return () => {
      gpsAbortRef.current?.abort();
      deviceGpsAbortRef.current?.abort();
    };
  }, []);

  const stopGps = useCallback(() => {
    gpsAbortRef.current?.abort();
    gpsAbortRef.current = null;
  }, []);

  const handleLocateDevice = useCallback(() => {
    deviceGpsAbortRef.current?.abort();
    const controller = new AbortController();
    deviceGpsAbortRef.current = controller;
    setLocatingDevice(true);

    void captureHighAccuracyPosition({
      maxAllowedAccuracyMeters: MAX_GPS_ACCURACY_METERS,
      minSamples: 1,
      targetSamples: 3,
      maxWaitMs: 12000,
      signal: controller.signal,
    }).then(async (result) => {
      if (controller.signal.aborted) return;
      setLocatingDevice(false);

      if (result.ok) {
        const { lat, lng, accuracy } = result.fix;
        const roundedAcc = Math.max(1, Math.round(accuracy));
        setDeviceLocation({
          lat,
          lng,
          accuracyMeters: roundedAcc,
          addressLabel: '',
          timestamp: Date.now(),
        });
        setPickerCenter({ lat, lng });
        setFocusCoords((prev) => ({ lat, lng, zoom: 17, seq: (prev?.seq ?? 0) + 1 }));

        // If the publish flow is open, keep it synced with this fresh lock too
        setLocation({
          lat,
          lng,
          accuracyMeters: roundedAcc,
          addressLabel: '',
        });
        setGpsStatus('locked');
        setGpsMessage(`GPS exacto (±${roundedAcc} m)`);

        const addr = await reverseGeocodeAddress(lat, lng, controller.signal);
        if (!controller.signal.aborted && (addr.fullAddress || addr.publicArea)) {
          const cleanAddr = clampString(
            addr.fullAddress || addr.publicArea,
            FIELD_LIMITS.addressLabel
          );
          setDeviceLocation((prev) =>
            prev ? { ...prev, addressLabel: cleanAddr } : prev
          );
          setLocation((prev) =>
            prev ? { ...prev, addressLabel: cleanAddr } : prev
          );
          onNotify(`Ubicación fijada en ${cleanAddr} (±${roundedAcc} m).`, 'success');
        } else {
          onNotify(`Tu dispositivo quedó ubicado en el mapa (±${roundedAcc} m).`, 'success');
        }
      } else if (result.bestCoarseFix) {
        const { lat, lng, accuracy } = result.bestCoarseFix;
        const roundedAcc = Math.max(1, Math.round(accuracy));
        setDeviceLocation({
          lat,
          lng,
          accuracyMeters: roundedAcc,
          addressLabel: '',
          timestamp: Date.now(),
        });
        setPickerCenter({ lat, lng });
        setFocusCoords((prev) => ({ lat, lng, zoom: 15, seq: (prev?.seq ?? 0) + 1 }));
        onNotify(
          `Señal aproximada (±${roundedAcc} m). Podés ajustar el punto exacto sobre el mapa antes de publicar.`,
          'info'
        );
      } else if (result.reason === 'denied') {
        onNotify(
          'Activá el permiso de ubicación en tu navegador para centrarte automáticamente en el mapa.',
          'warning'
        );
      } else {
        onNotify(
          'No pudimos obtener tu ubicación en este momento. Probá tocando el mapa al publicar.',
          'warning'
        );
      }
    });
  }, [onNotify]);

  const startAutoGps = useCallback(() => {
    stopGps();
    const controller = new AbortController();
    gpsAbortRef.current = controller;

    setGpsStatus('locating');
    setGpsMessage('Buscando tu ubicación precisa (±60 m)...');

    void captureHighAccuracyPosition({
      maxAllowedAccuracyMeters: MAX_GPS_ACCURACY_METERS,
      minSamples: 2,
      targetSamples: 3,
      maxWaitMs: 14000,
      signal: controller.signal,
      onProgress: (fix) => {
        if (controller.signal.aborted) return;
        if (fix.accuracy <= MAX_GPS_ACCURACY_METERS) {
          setGpsMessage(`Señal GPS obtenida (±${Math.round(fix.accuracy)} m)...`);
        } else {
          setPickerCenter({ lat: fix.lat, lng: fix.lng });
          setGpsMessage(`Afinando señal (actual ±${Math.round(fix.accuracy)} m)...`);
        }
      },
    }).then(async (result) => {
      if (controller.signal.aborted) return;

      if (result.ok) {
        const { lat, lng, accuracy } = result.fix;
        setLocation({
          lat,
          lng,
          accuracyMeters: Math.round(accuracy),
          addressLabel: '',
        });
        setPickerCenter({ lat, lng });
        setGpsStatus('locked');
        setGpsMessage(`GPS exacto (±${Math.round(accuracy)} m)`);

        const addr = await reverseGeocodeAddress(lat, lng, controller.signal);
        if (!controller.signal.aborted && (addr.fullAddress || addr.publicArea)) {
          setLocation((prev) =>
            prev
              ? {
                  ...prev,
                  addressLabel: clampString(
                    addr.fullAddress || addr.publicArea,
                    FIELD_LIMITS.addressLabel
                  ),
                }
              : prev
          );
        }
      } else {
        if (result.bestCoarseFix) {
          setPickerCenter({
            lat: result.bestCoarseFix.lat,
            lng: result.bestCoarseFix.lng,
          });
        }
        setGpsStatus('needs_manual');
        if (result.reason === 'denied') {
          setGpsMessage('Permiso GPS bloqueado. Tocá el mapa o buscá la calle para ubicar el avistamiento.');
        } else if (result.reason === 'low_accuracy') {
          setGpsMessage('Señal imprecisa desde este dispositivo. Marcá el punto exacto en el mapa o buscá la calle.');
        } else {
          setGpsMessage('No pudimos obtener GPS automático. Marcá el punto en el mapa o buscá la dirección.');
        }
      }
    });
  }, [stopGps]);

  const handleStartQuickEvent = (eventType: CommunityEventType, openCamera = true) => {
    justCapturedRef.current = false;
    setPendingType(eventType);
    setCapturedPhotoUrl(null);
    setCustomLabel(
      eventType === 'otra_mascota'
        ? 'Lorito / Ave perdida'
        : eventType === 'gato_perdido'
        ? 'Gato Perdido'
        : 'Perro Perdido'
    );
    setNote('');
    setAddressQuery('');
    setAddressResults([]);

    // Reuse a fresh accurate device location immediately if the user already pressed "Mi ubicación"
    const isFreshAccurate =
      deviceLocation &&
      Date.now() - deviceLocation.timestamp < 120_000 &&
      deviceLocation.accuracyMeters <= MAX_GPS_ACCURACY_METERS;

    if (isFreshAccurate && deviceLocation) {
      stopGps();
      setLocation({
        lat: deviceLocation.lat,
        lng: deviceLocation.lng,
        accuracyMeters: deviceLocation.accuracyMeters,
        addressLabel: deviceLocation.addressLabel || '',
      });
      setPickerCenter({ lat: deviceLocation.lat, lng: deviceLocation.lng });
      setGpsStatus('locked');
      setGpsMessage(`GPS exacto (±${deviceLocation.accuracyMeters} m)`);
    } else {
      setLocation(null);
      startAutoGps();
    }

    if (openCamera) {
      setCameraOpen(true);
      setConfirmOpen(false);
    } else {
      setCameraOpen(false);
      setConfirmOpen(true);
    }
  };

  const handleCancelFlow = () => {
    justCapturedRef.current = false;
    stopGps();
    setCameraOpen(false);
    setConfirmOpen(false);
    setPendingType(null);
    setCapturedPhotoUrl(null);
    setCustomLabel('');
    setNote('');
    setLocation(null);
    setGpsStatus('idle');
    setAddressQuery('');
    setAddressResults([]);
  };

  const handleCameraCaptured = (dataUrl: string) => {
    justCapturedRef.current = true;
    setCapturedPhotoUrl(dataUrl);
    setCameraOpen(false);
    setConfirmOpen(true);
  };

  const handleCameraClosed = () => {
    setCameraOpen(false);
    if (justCapturedRef.current) {
      justCapturedRef.current = false;
      return;
    }
    if (!confirmOpen) {
      if (capturedPhotoUrl) {
        setConfirmOpen(true);
      } else {
        handleCancelFlow();
      }
    }
  };

  const handlePickManualLocation = useCallback(
    async (coords: { lat: number; lng: number }) => {
      stopGps();
      setLocation({
        lat: coords.lat,
        lng: coords.lng,
        accuracyMeters: 15,
        addressLabel: '',
      });
      setPickerCenter(coords);
      setGpsStatus('manual');
      setGpsMessage('Punto marcado en el mapa');

      const addr = await reverseGeocodeAddress(coords.lat, coords.lng);
      if (addr.fullAddress || addr.publicArea) {
        setLocation((prev) =>
          prev && Math.abs(prev.lat - coords.lat) < 0.0001 && Math.abs(prev.lng - coords.lng) < 0.0001
            ? {
                ...prev,
                addressLabel: clampString(
                  addr.fullAddress || addr.publicArea,
                  FIELD_LIMITS.addressLabel
                ),
              }
            : prev
        );
      }
    },
    [stopGps]
  );

  const handleSearchAddress = async (e: FormEvent) => {
    e.preventDefault();
    const q = addressQuery.trim();
    if (q.length < 4) {
      onNotify('Escribí al menos una calle y localidad para buscar.', 'info');
      return;
    }
    setSearchingAddress(true);
    try {
      const results = await forwardGeocodeAddress(q);
      setAddressResults(results);
      if (results.length === 0) {
        onNotify('No encontramos esa dirección. Probá agregando barrio o ciudad.', 'warning');
      }
    } finally {
      setSearchingAddress(false);
    }
  };

  const handleSelectAddressResult = (place: GeocodedPlace) => {
    stopGps();
    setLocation({
      lat: place.lat,
      lng: place.lng,
      accuracyMeters: 20,
      addressLabel: clampString(place.label, FIELD_LIMITS.addressLabel),
    });
    setPickerCenter({ lat: place.lat, lng: place.lng });
    setGpsStatus('manual');
    setGpsMessage('Dirección seleccionada');
    setAddressResults([]);
  };

  const handlePublishEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingType || publishing) return;

    if (!location) {
      onNotify(
        'Esperá un instante a que se fije el GPS o marcá el punto en el mapa antes de publicar.',
        'warning'
      );
      setGpsStatus('needs_manual');
      return;
    }

    setPublishing(true);
    try {
      const eventId = generateSecureRoomId('ev');
      const hasPhoto = Boolean(capturedPhotoUrl);
      const photoId = hasPhoto ? generateSecureRoomId('ep') : '';
      const species: PetSpecies =
        pendingType === 'gato_perdido'
          ? 'gato'
          : pendingType === 'otra_mascota'
          ? 'otro'
          : 'perro';
      const defaultLabel =
        pendingType === 'gato_perdido'
          ? 'Gato Perdido'
          : pendingType === 'otra_mascota'
          ? 'Otra mascota perdida'
          : 'Perro Perdido';
      const label = clampString(
        pendingType === 'otra_mascota' && customLabel.trim() ? customLabel.trim() : defaultLabel,
        FIELD_LIMITS.communityEventLabel
      );
      const safeReporterUid = isSignedIn && currentUserUid ? currentUserUid : '';
      const safeReporterName = clampString(
        isSignedIn ? currentUserName || 'Vecino de la red' : 'Vecino solidario',
        FIELD_LIMITS.communityReporterName
      );

      const batch = writeBatch(db);
      batch.set(doc(db, 'communityEvents', eventId), {
        id: eventId,
        eventType: pendingType,
        species,
        label: clampString(label, FIELD_LIMITS.communityEventLabel),
        lat: Number(location.lat.toFixed(6)),
        lng: Number(location.lng.toFixed(6)),
        accuracyMeters: Math.max(0, Math.min(100000, Math.round(location.accuracyMeters))),
        addressLabel: clampString(location.addressLabel || '', FIELD_LIMITS.addressLabel),
        note: clampString(note, FIELD_LIMITS.communityEventNote),
        hasPhoto,
        photoId,
        reporterUid: safeReporterUid,
        reporterName: safeReporterName,
        active: true,
        createdAt: serverTimestamp(),
      });

      if (hasPhoto && capturedPhotoUrl) {
        batch.set(doc(db, 'communityEventPhotos', photoId), {
          photoId,
          eventId,
          dataUrl: capturedPhotoUrl,
          reporterUid: safeReporterUid,
          createdAt: serverTimestamp(),
        });
      }

      await batch.commit();

      if (hasPhoto && capturedPhotoUrl) {
        cacheCommunityPhoto(photoId, capturedPhotoUrl);
        setEventPhotos((prev) => ({ ...prev, [eventId]: capturedPhotoUrl }));
      }

      setSpeciesFilter('all');
      setSelectedMarkerId(eventId);
      handleCancelFlow();
      onNotify(
        `¡${label} publicado en el mapa comunitario! Ya pueden verlo todas las personas.`,
        'success'
      );
    } catch (err) {
      console.error('Error publishing community event:', err);
      onNotify(
        'No se pudo publicar el avistamiento. Revisá tu conexión e intentá nuevamente.',
        'warning'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleResolveCommunityEvent = async (ev: CommunityEvent) => {
    if (!isSignedIn || resolvingEventId) return;
    if (!emailVerified && !isAdmin) {
      onNotify('Confirmá tu correo para poder cerrar este reporte.', 'warning');
      return;
    }
    setResolvingEventId(ev.id);
    try {
      await updateDoc(doc(db, 'communityEvents', ev.id), {
        active: false,
      });
      if (selectedMarkerId === ev.id) {
        setSelectedMarkerId(null);
      }
      onNotify(`Reporte «${ev.label}» retirado del mapa comunitario.`, 'success');
    } catch (err) {
      console.error('Error resolving community event:', err);
      onNotify('No se pudo retirar este reporte del mapa.', 'warning');
    } finally {
      setResolvingEventId(null);
    }
  };

  // Filtered datasets
  const visibleOfficialPets = useMemo(() => (isSignedIn ? lostPets : []), [isSignedIn, lostPets]);

  const filteredEvents = useMemo(() => {
    if (speciesFilter === 'all') return communityEvents;
    return communityEvents.filter((ev) => ev.species === speciesFilter);
  }, [communityEvents, speciesFilter]);

  const filteredPets = useMemo(() => {
    if (speciesFilter === 'all') return visibleOfficialPets;
    return visibleOfficialPets.filter((p) => p.species === speciesFilter);
  }, [visibleOfficialPets, speciesFilter]);

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    const eventMarkers: MapMarkerItem[] = filteredEvents
      .filter((ev) => Number.isFinite(ev.lat) && Number.isFinite(ev.lng))
      .map((ev) => ({
        id: ev.id,
        lat: ev.lat,
        lng: ev.lng,
        label: ev.label,
        address: ev.addressLabel || undefined,
        sublabel: ev.note || `${ev.reporterName || 'Vecino'} · ${formatRelativeDate(ev.createdAt)}`,
        kind: 'approx',
        species: ev.species,
        pulsing: true,
        photoUrl: eventPhotos[ev.id],
        isCommunityEvent: true,
      }));

    const petMarkers: MapMarkerItem[] = filteredPets
      .filter((p) => Number.isFinite(p.approxLat) && Number.isFinite(p.approxLng))
      .map((p) => ({
        id: p.petCode,
        lat: p.approxLat,
        lng: p.approxLng,
        label: `Se busca a ${p.name}`,
        petName: p.name,
        sublabel: `${p.approxAreaName || 'Zona aproximada'} · ${p.petCode}`,
        kind: 'approx',
        species: p.species,
        pulsing: true,
      }));

    return [...eventMarkers, ...petMarkers];
  }, [filteredEvents, filteredPets, eventPhotos]);

  const mapCenter = useMemo(() => {
    if (selectedMarkerId) {
      const evMatch = filteredEvents.find((ev) => ev.id === selectedMarkerId);
      if (evMatch) return { lat: evMatch.lat, lng: evMatch.lng };
      const petMatch = filteredPets.find((p) => p.petCode === selectedMarkerId);
      if (petMatch) return { lat: petMatch.approxLat, lng: petMatch.approxLng };
    }
    if (filteredEvents.length > 0) {
      return { lat: filteredEvents[0].lat, lng: filteredEvents[0].lng };
    }
    if (filteredPets.length > 0) {
      return { lat: filteredPets[0].approxLat, lng: filteredPets[0].approxLng };
    }
    return DEFAULT_MAP_CENTER;
  }, [filteredEvents, filteredPets, selectedMarkerId]);

  const counts = useMemo(
    () => ({
      all: communityEvents.length + visibleOfficialPets.length,
      perro:
        communityEvents.filter((e) => e.species === 'perro').length +
        visibleOfficialPets.filter((p) => p.species === 'perro').length,
      gato:
        communityEvents.filter((e) => e.species === 'gato').length +
        visibleOfficialPets.filter((p) => p.species === 'gato').length,
      otro:
        communityEvents.filter((e) => e.species === 'otro').length +
        visibleOfficialPets.filter((p) => p.species === 'otro').length,
    }),
    [communityEvents, visibleOfficialPets]
  );

  const totalActive = counts.all;
  const resolvedSubtitle =
    subtitle ||
    (isSignedIn
      ? 'Publicá en un click alertas con foto de perros, gatos, loritos, tortugas, conejos u otras mascotas para que toda la comunidad los vea en el mapa al instante.'
      : 'Abierto a todos, con o sin membresía: publicá en un click un avistamiento con foto de cualquier mascota (perro, gato, lorito, tortuga, conejo y más) para ayudar a que vuelva a casa.');

  const isLoadingFeed = loadingEvents || (isSignedIn && loading);

  return (
    <section
      id={id}
      className={`rounded-[2rem] border border-[#E8D9C8] bg-white overflow-hidden shadow-[0_18px_45px_-28px_rgba(38,32,29,0.22)] ${
        compact ? 'p-5 md:p-6' : 'p-6 md:p-8'
      }`}
    >
      {/* Header (Centered across mobile, tablet, and desktop) */}
      <div className="flex flex-col items-center text-center gap-4 mb-6">
        <div className="max-w-2xl mx-auto">
          <div className="inline-flex items-center justify-center gap-2 text-xs font-semibold text-[#D44A3A] mb-2">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              {totalActive > 0 && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D44A3A] opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                  totalActive > 0 ? 'bg-[#D44A3A]' : 'bg-[#14857C]'
                }`}
              />
            </span>
            <span>Mapa abierto a toda la comunidad · Con o sin membresía</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0E6E68] mb-1.5 text-balance">
            {title}
          </h2>
          <p className="text-xs sm:text-sm text-[#63564E] leading-relaxed text-balance">
            {resolvedSubtitle}
          </p>
        </div>

        {/* Centered Responsive Species Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filtrar alertas por especie"
          className="grid grid-cols-2 min-[420px]:grid-cols-4 sm:flex sm:flex-wrap items-center justify-center gap-1 p-1.5 rounded-2xl bg-[#F8EFE4] border border-[#E8D9C8] w-full max-w-md sm:w-fit sm:max-w-full mx-auto"
        >
          {(
            [
              { id: 'all', label: `Todas (${counts.all})` },
              { id: 'perro', label: `Perros (${counts.perro})` },
              { id: 'gato', label: `Gatos (${counts.gato})` },
              { id: 'otro', label: `Otras (${counts.otro})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={speciesFilter === item.id}
              onClick={() => {
                setSpeciesFilter(item.id);
                setSelectedMarkerId(null);
              }}
              className={`px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap text-center cursor-pointer ${
                speciesFilter === item.id
                  ? 'bg-white text-[#0E6E68] shadow-sm'
                  : 'text-[#63564E] hover:text-[#0E6E68]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1-CLICK QUICK PUBLISH BAR — Centered & balanced on all devices */}
      <div className="mb-6 rounded-2xl border border-[#F4B8AE]/80 bg-gradient-to-br from-[#FFF0EC] via-[#FFFBF6] to-[#FEF3C7]/45 p-4 sm:p-5 text-center">
        <div className="flex flex-col items-center gap-4">
          <div className="max-w-xl mx-auto">
            <p className="text-sm font-semibold text-[#0E6E68] inline-flex items-center justify-center gap-2">
              <Camera className="w-4 h-4 text-[#D44A3A] shrink-0" />
              <span>¿Viste una mascota perdida? Publicalo en un click</span>
            </p>
            <p className="text-xs text-[#63564E] mt-1 leading-relaxed">
              Tocá un botón para sacar la foto del avistamiento y dejarla visible sobre el mapa para
              todas las personas, tengan o no membresía.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleLocateDevice}
              disabled={locatingDevice}
              title="Ubicar mi dispositivo en el mapa antes de sacar la foto"
              className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-3 rounded-2xl border text-xs sm:text-sm font-semibold shadow-xs transition-colors whitespace-nowrap cursor-pointer disabled:opacity-70 ${
                deviceLocation && deviceLocation.accuracyMeters <= MAX_GPS_ACCURACY_METERS
                  ? 'bg-[#2563EB] border-[#1D4ED8] text-white hover:bg-[#1D4ED8]'
                  : 'bg-white border-[#E8D9C8] text-[#0E6E68] hover:bg-[#E0F4F1]'
              }`}
            >
              {locatingDevice ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <LocateFixed className="w-4 h-4 shrink-0" />
              )}
              <span>
                {locatingDevice
                  ? 'Ubicando...'
                  : deviceLocation && deviceLocation.accuracyMeters <= MAX_GPS_ACCURACY_METERS
                  ? 'Ubicado'
                  : 'Mi ubicación'}
              </span>
            </button>

            <motion.button
              type="button"
              whileHover={{ y: -1.5, scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => handleStartQuickEvent('perro_perdido', true)}
              className="huellitas-coral-btn inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 rounded-2xl text-[#FFFBF6] text-xs sm:text-sm font-semibold shadow-sm whitespace-nowrap cursor-pointer"
            >
              <Dog className="w-4 h-4 shrink-0" />
              <span>Perro Perdido</span>
              <Camera className="w-3.5 h-3.5 opacity-90 hidden min-[400px]:inline shrink-0" />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -1.5, scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => handleStartQuickEvent('gato_perdido', true)}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 rounded-2xl bg-[#D97706] hover:bg-[#B45309] text-[#FFFBF6] text-xs sm:text-sm font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              <Cat className="w-4 h-4 shrink-0" />
              <span>Gato Perdido</span>
              <Camera className="w-3.5 h-3.5 opacity-90 hidden min-[400px]:inline shrink-0" />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -1.5, scale: 1.01 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => handleStartQuickEvent('otra_mascota', true)}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-3 rounded-2xl bg-[#0E6E68] hover:bg-[#0A5652] text-[#FFFBF6] text-xs sm:text-sm font-semibold shadow-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              <PawMark className="w-4 h-4 shrink-0" />
              <span>Otra mascota</span>
              <Camera className="w-3.5 h-3.5 opacity-90 hidden min-[400px]:inline shrink-0" />
            </motion.button>
          </div>

          {deviceLocation && (
            <p className="inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#1D4ED8] bg-[#EFF6FF] border border-[#BFDBFE] px-3 py-1.5 rounded-xl max-w-full">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Dispositivo ubicado
                {deviceLocation.addressLabel ? `: ${deviceLocation.addressLabel}` : ''} (±
                {deviceLocation.accuracyMeters} m)
              </span>
            </p>
          )}
        </div>
      </div>

      {isLoadingFeed ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-[320px] sm:h-[360px] rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] animate-pulse" />
          <div className="lg:col-span-5 space-y-3">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-32 rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Interactive Map */}
          <div className="lg:col-span-7 flex flex-col gap-2.5">
            <HuellitasMap
              center={mapCenter}
              zoom={mapMarkers.length > 0 ? 13 : 12}
              mode="public"
              markers={mapMarkers}
              selectedId={selectedMarkerId}
              onSelectMarker={(idValue) => setSelectedMarkerId(idValue)}
              onLocateDevice={handleLocateDevice}
              locatingDevice={locatingDevice}
              deviceLocation={deviceLocation}
              focusCoords={focusCoords}
              heightClass={compact ? 'h-[320px] sm:h-[360px] md:h-[400px]' : 'h-[320px] sm:h-[380px] md:h-[460px]'}
            />
            <div className="flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-2 text-[11px] text-[#63564E] px-1 text-center sm:text-left">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#14857C] shrink-0" />
                <span>
                  Los avistamientos comunitarios muestran la foto para todos; las fichas oficiales
                  protegen el domicilio exacto.
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-[#0E6E68] font-medium whitespace-nowrap">
                <Radio className="w-3.5 h-3.5 text-[#D44A3A]" />
                <span>En vivo</span>
              </span>
            </div>
          </div>

          {/* Unified Alerts & Sightings List */}
          <div className="lg:col-span-5 flex flex-col max-h-[485px]">
            {filteredEvents.length === 0 && filteredPets.length === 0 ? (
              <div className="flex-1 rounded-2xl border border-[#E8D9C8] bg-[#FFFBF6] p-7 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center mb-3">
                  <PawMark className="w-6 h-6" />
                </div>
                <h3 className="font-display text-lg font-semibold text-[#0E6E68] mb-1">
                  {totalActive === 0
                    ? 'Sin reportes activos ahora'
                    : 'No hay reportes en esta categoría'}
                </h3>
                <p className="text-xs text-[#63564E] leading-relaxed max-w-xs mb-4">
                  {totalActive === 0
                    ? 'Si ves un perro, gato, lorito, tortuga, conejo u otra mascota perdida, tocá el botón correspondiente arriba para sacar una foto y fijarlo en el mapa.'
                    : 'Cambiá el filtro superior para ver otras especies activas.'}
                </p>
                {!isSignedIn && onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="text-xs font-semibold text-[#0E6E68] underline underline-offset-4 hover:text-[#14857C] cursor-pointer"
                  >
                    Ingresar para ver alertas oficiales de collares
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-3 overflow-y-auto pr-1 flex-1">
                {/* 1. Public Community Sightings (with photos, visible to ALL) */}
                {filteredEvents.map((ev) => {
                  const selected = selectedMarkerId === ev.id;
                  const photoUrl = eventPhotos[ev.id];
                  const isCat = ev.species === 'gato';
                  const isOther = ev.species === 'otro';
                  const canResolve =
                    isSignedIn &&
                    (isAdmin || (Boolean(ev.reporterUid) && ev.reporterUid === currentUserUid));

                  return (
                    <motion.li
                      key={ev.id}
                      layout
                      onClick={() => setSelectedMarkerId(ev.id)}
                      className={`rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                        selected
                          ? isCat
                            ? 'border-[#D97706] bg-[#FEF3C7]/40'
                            : isOther
                            ? 'border-[#0E6E68] bg-[#E0F4F1]/60'
                            : 'border-[#D44A3A] bg-[#FFF0EC]/75'
                          : isCat
                          ? 'border-[#F5D08A] bg-[#FFFBF6] hover:border-[#D97706]'
                          : isOther
                          ? 'border-[#9FD5CC] bg-[#FFFBF6] hover:border-[#0E6E68]'
                          : 'border-[#F4B8AE]/80 bg-[#FFFBF6] hover:border-[#D44A3A]'
                      }`}
                    >
                      <div className="flex gap-3">
                        <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#F8EFE4] shrink-0 relative border border-[#E8D9C8]">
                          {photoUrl ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxUrl({
                                  url: photoUrl,
                                  caption: `${ev.label}${ev.addressLabel ? ` · ${ev.addressLabel}` : ''}`,
                                });
                              }}
                              aria-label="Ampliar foto del avistamiento"
                              className="group relative w-full h-full block cursor-pointer"
                            >
                              <img
                                src={photoUrl}
                                alt={`Foto de ${ev.label}`}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 flex items-center justify-center transition-colors">
                                <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                              </span>
                            </button>
                          ) : (
                            <div
                              className={`w-full h-full flex items-center justify-center ${
                                isCat
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : isOther
                                  ? 'bg-[#E0F4F1] text-[#0E6E68]'
                                  : 'bg-[#FFF0EC] text-[#D44A3A]'
                              }`}
                            >
                              {isCat ? (
                                <Cat className="w-7 h-7" />
                              ) : isOther ? (
                                <PawMark className="w-7 h-7" />
                              ) : (
                                <Dog className="w-7 h-7" />
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                                isCat
                                  ? 'text-[#B45309]'
                                  : isOther
                                  ? 'text-[#0E6E68]'
                                  : 'text-[#B33628]'
                              }`}
                            >
                              {isCat ? (
                                <Cat className="w-3 h-3" />
                              ) : isOther ? (
                                <PawMark className="w-3 h-3" />
                              ) : (
                                <Dog className="w-3 h-3" />
                              )}
                              <span>
                                {isOther ? 'Otra mascota · Público' : 'Avistamiento · Público'}
                              </span>
                            </span>
                            <span className="text-[10px] text-[#63564E] whitespace-nowrap">
                              {formatRelativeDate(ev.createdAt)}
                            </span>
                          </div>
                          <h3 className="font-display text-lg font-semibold text-[#0E6E68] truncate leading-snug">
                            {ev.label}
                          </h3>
                          {ev.note && (
                            <p className="text-[11px] text-[#26201D] line-clamp-2 leading-snug">
                              {ev.note}
                            </p>
                          )}
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#63564E] truncate max-w-full">
                            <MapPin
                              className={`w-3 h-3 shrink-0 ${
                                isCat
                                  ? 'text-[#D97706]'
                                  : isOther
                                  ? 'text-[#0E6E68]'
                                  : 'text-[#D44A3A]'
                              }`}
                            />
                            <span className="truncate">
                              {ev.addressLabel || `${ev.lat.toFixed(4)}, ${ev.lng.toFixed(4)}`}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2 border-t border-[#E8D9C8]/70 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#63564E] truncate">
                          Publicado por {ev.reporterName || 'Vecino solidario'}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMarkerId(ev.id);
                            }}
                            className="font-semibold text-[#0E6E68] hover:underline cursor-pointer"
                          >
                            Ver en mapa
                          </button>
                          {canResolve && (
                            <button
                              type="button"
                              disabled={resolvingEventId === ev.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleResolveCommunityEvent(ev);
                              }}
                              className="inline-flex items-center gap-1 text-[#B33628] hover:underline disabled:opacity-50 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{resolvingEventId === ev.id ? '...' : 'Resuelto'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.li>
                  );
                })}

                {/* 2. Official Registered Collar Lost Alerts (Members with account ONLY) */}
                {filteredPets.map((pet) => {
                  const selected = selectedMarkerId === pet.petCode;
                  const waPhone = sanitizePhoneForWhatsApp(pet.publicContactPhone);
                  return (
                    <motion.li
                      key={pet.petCode}
                      layout
                      onClick={() => setSelectedMarkerId(pet.petCode)}
                      className={`rounded-2xl border p-3.5 transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#0E6E68] bg-[#E0F4F1]/50'
                          : 'border-[#9FD5CC]/80 bg-[#FFFBF6] hover:border-[#0E6E68]'
                      }`}
                    >
                      <div className="flex gap-3">
                        <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#F8EFE4] shrink-0 relative">
                          <SafeImage
                            src={pet.photoUrl}
                            alt={`Alerta de ${pet.name}`}
                            className="w-full h-full object-cover"
                            fallbackLabel={pet.name}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0E6E68]">
                              <BellRing className="w-3 h-3 text-[#D44A3A]" />
                              <span>Collar oficial · {SPECIES_LABELS[pet.species]}</span>
                            </span>
                            <span className="text-[10px] text-[#63564E] whitespace-nowrap">
                              {formatRelativeDate(pet.updatedAt || pet.createdAt)}
                            </span>
                          </div>
                          <h3 className="font-display text-lg font-semibold text-[#0E6E68] truncate leading-snug">
                            {pet.name}
                          </h3>
                          <p className="text-[11px] text-[#63564E] truncate">
                            {[pet.breed, pet.color, pet.age].filter(Boolean).join(' · ') || 'Sin detalles'}
                          </p>
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-[#26201D] truncate max-w-full">
                            <MapPin className="w-3 h-3 text-[#D44A3A] shrink-0" />
                            <span className="truncate">{pet.approxAreaName || 'Zona aproximada'}</span>
                          </p>
                        </div>
                      </div>

                      {pet.rewardNote && (
                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#0E6E68] bg-[#E0F4F1] px-2.5 py-1 rounded-lg">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span className="truncate">{pet.rewardNote}</span>
                        </p>
                      )}

                      <div className="mt-3 pt-2.5 border-t border-[#E8D9C8]/70 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPetCard(pet.petCode);
                          }}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] transition-colors cursor-pointer"
                        >
                          <span>Ver ficha y avisar</span>
                        </button>
                        {waPhone && (
                          <a
                            href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                              `Hola! Vi la alerta comunitaria de ${pet.name} en HUELLITAS (${pet.petCode}).`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center justify-center gap-1 py-2 px-3 rounded-xl border border-[#14857C]/40 bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#E0F4F1] transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* IN-APP CAMERA MODAL FOR 1-CLICK SIGHTING PHOTO */}
      <CameraCaptureModal
        open={cameraOpen}
        onClose={handleCameraClosed}
        onCapture={handleCameraCaptured}
        title={
          pendingType === 'gato_perdido'
            ? 'Sacá una foto del gato perdido'
            : pendingType === 'otra_mascota'
            ? 'Sacá una foto de la mascota'
            : 'Sacá una foto del perro perdido'
        }
        locationStatus={gpsStatus}
        locationLabel={
          location?.addressLabel
            ? `${location.addressLabel} (±${location.accuracyMeters} m)`
            : gpsMessage
        }
        onRequestLocation={startAutoGps}
      />

      {/* PUBLISH SIGHTING CONFIRMATION MODAL */}
      <AnimatePresence>
        {confirmOpen && pendingType && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleCancelFlow}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-[2rem] bg-[#FFFBF6] border border-[#E8D9C8] shadow-2xl"
            >
              <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-6 py-4 bg-[#FFFBF6]/95 backdrop-blur-xs border-b border-[#E8D9C8]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center text-[#FFFBF6] shrink-0 ${
                      pendingType === 'gato_perdido'
                        ? 'bg-[#D97706]'
                        : pendingType === 'otra_mascota'
                        ? 'bg-[#0E6E68]'
                        : 'bg-[#D44A3A]'
                    }`}
                  >
                    {pendingType === 'gato_perdido' ? (
                      <Cat className="w-5 h-5" />
                    ) : pendingType === 'otra_mascota' ? (
                      <PawMark className="w-5 h-5" />
                    ) : (
                      <Dog className="w-5 h-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg font-semibold text-[#0E6E68] truncate">
                      Publicar{' '}
                      {pendingType === 'gato_perdido'
                        ? 'Gato Perdido'
                        : pendingType === 'otra_mascota'
                        ? customLabel.trim() || 'Otra mascota'
                        : 'Perro Perdido'}
                    </h3>
                    <p className="text-[11px] text-[#63564E]">
                      Visible en el mapa para todos, con o sin membresía
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCancelFlow}
                  aria-label="Cerrar"
                  className="p-2 rounded-xl text-[#63564E] hover:bg-[#F8EFE4] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handlePublishEvent} className="p-6 space-y-5">
                {/* Species selector for "Otra mascota" */}
                {pendingType === 'otra_mascota' && (
                  <div className="rounded-2xl border border-[#9FD5CC] bg-[#E0F4F1]/55 p-4 space-y-2.5">
                    <label className="block text-xs font-semibold text-[#0E6E68]">
                      ¿Qué tipo de mascota es?
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {OTHER_PET_QUICK_LABELS.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setCustomLabel(option)}
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-medium border transition-colors cursor-pointer ${
                            customLabel === option
                              ? 'bg-[#0E6E68] border-[#0E6E68] text-[#FFFBF6]'
                              : 'bg-white border-[#9FD5CC] text-[#0E6E68] hover:bg-[#E0F4F1]'
                          }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.communityEventLabel}
                      value={customLabel}
                      onChange={(e) => setCustomLabel(e.target.value)}
                      placeholder="Ej: Lorito verde perdido, Tortuga terrestre..."
                      className="w-full h-10 px-3.5 rounded-xl border border-[#9FD5CC] bg-white text-xs sm:text-sm text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                )}

                {/* Photo Preview / Retake */}
                <div>
                  {capturedPhotoUrl ? (
                    <div className="relative rounded-2xl overflow-hidden border border-[#E8D9C8] bg-[#F8EFE4] aspect-[4/3] max-h-60 w-full">
                      <img
                        src={capturedPhotoUrl}
                        alt="Vista previa del avistamiento"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-2.5 right-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmOpen(false);
                            setCameraOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 text-[#0E6E68] text-xs font-semibold shadow-sm hover:bg-white cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Cambiar foto</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCapturedPhotoUrl(null)}
                          aria-label="Quitar foto"
                          className="p-1.5 rounded-xl bg-white/95 text-[#B33628] shadow-sm hover:bg-white cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmOpen(false);
                        setCameraOpen(true);
                      }}
                      className="w-full py-5 px-4 rounded-2xl border-2 border-dashed border-[#DCC7B0] bg-[#F8EFE4]/50 hover:bg-[#F8EFE4] text-[#0E6E68] text-xs font-semibold flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Camera className="w-5 h-5 text-[#D44A3A]" />
                      <span>Agregar foto del avistamiento</span>
                    </button>
                  )}
                </div>

                {/* GPS Location Status + Desktop Fallback Picker */}
                <div className="rounded-2xl border border-[#E8D9C8] bg-white p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {gpsStatus === 'locating' ? (
                        <Loader2 className="w-4 h-4 text-[#0E6E68] animate-spin shrink-0 mt-0.5" />
                      ) : (
                        <MapPin
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            location ? 'text-[#14857C]' : 'text-[#D44A3A]'
                          }`}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0E6E68]">
                          {gpsMessage || 'Ubicación del avistamiento'}
                        </p>
                        {location && (
                          <p className="text-[11px] text-[#63564E] mt-0.5 break-words">
                            {location.addressLabel ||
                              `${location.lat.toFixed(5)}, ${location.lng.toFixed(5)}`}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={startAutoGps}
                      className="text-[11px] font-semibold text-[#14857C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Reintentar GPS
                    </button>
                  </div>

                  {/* Always show quick manual picker when GPS isn't locked yet or user wants to adjust */}
                  {gpsStatus !== 'locating' && (
                    <div className="space-y-2.5 pt-2 border-t border-[#F8EFE4]">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={addressQuery}
                          onChange={(e) => setAddressQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSearchAddress(e);
                            }
                          }}
                          placeholder="Buscar calle y ciudad (opcional)..."
                          className="flex-1 h-9 px-3 rounded-xl border border-[#DCC7B0] bg-[#FFFBF6] text-xs focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                        />
                        <button
                          type="button"
                          disabled={searchingAddress}
                          onClick={(e) => void handleSearchAddress(e)}
                          className="px-3 h-9 rounded-xl bg-[#E0F4F1] text-[#0E6E68] text-xs font-medium hover:bg-[#BCE6DF] inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                        >
                          {searchingAddress ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Search className="w-3.5 h-3.5" />
                          )}
                          <span>Buscar</span>
                        </button>
                      </div>

                      {addressResults.length > 0 && (
                        <ul className="rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] divide-y divide-[#F8EFE4] max-h-36 overflow-y-auto">
                          {addressResults.map((place, i) => (
                            <li key={`${place.lat}-${place.lng}-${i}`}>
                              <button
                                type="button"
                                onClick={() => handleSelectAddressResult(place)}
                                className="w-full text-left px-3 py-2 text-xs text-[#26201D] hover:bg-[#E0F4F1] cursor-pointer"
                              >
                                {place.label}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}

                      <p className="text-[11px] text-[#63564E]">
                        O tocá directamente sobre el mapa para ajustar el pin exacto:
                      </p>
                      <HuellitasMap
                        center={location ? { lat: location.lat, lng: location.lng } : pickerCenter}
                        zoom={15}
                        mode="picker"
                        markers={
                          location
                            ? [
                                {
                                  id: 'pending-pin',
                                  lat: location.lat,
                                  lng: location.lng,
                                  label:
                                    pendingType === 'gato_perdido'
                                      ? 'Gato Perdido'
                                      : pendingType === 'otra_mascota'
                                      ? customLabel.trim() || 'Otra mascota'
                                      : 'Perro Perdido',
                                  kind: 'sighting',
                                  species:
                                    pendingType === 'gato_perdido'
                                      ? 'gato'
                                      : pendingType === 'otra_mascota'
                                      ? 'otro'
                                      : 'perro',
                                  photoUrl: capturedPhotoUrl || undefined,
                                  isCommunityEvent: true,
                                },
                              ]
                            : []
                        }
                        onPickLocation={(coords) => void handlePickManualLocation(coords)}
                        heightClass="h-44"
                      />
                    </div>
                  )}
                </div>

                {/* Optional short note */}
                <div>
                  <label className="block text-xs font-semibold text-[#0E6E68] mb-1.5">
                    Nota breve (opcional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.communityEventNote}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ej: Estaba cerca de la plaza, tiene collar rojo y parece asustado..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 resize-none"
                  />
                  <p className="mt-1 text-right text-[10px] text-[#63564E]">
                    {note.length}/{FIELD_LIMITS.communityEventNote}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleCancelFlow}
                    className="px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-xs sm:text-sm font-medium text-[#63564E] hover:bg-[#F8EFE4] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={publishing || !location}
                    className="huellitas-coral-btn inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-[#FFFBF6] text-xs sm:text-sm font-semibold disabled:opacity-55 cursor-pointer"
                  >
                    {publishing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Publicando...</span>
                      </>
                    ) : (
                      <span>Publicar en el mapa</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PHOTO LIGHTBOX */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-2xl w-full rounded-3xl overflow-hidden bg-[#1F1A17] shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                aria-label="Cerrar imagen"
                className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
              <img
                src={lightboxUrl.url}
                alt={lightboxUrl.caption}
                className="w-full max-h-[75vh] object-contain bg-black"
              />
              <p className="px-5 py-3 text-xs text-[#FFFBF6]/90 text-center">
                {lightboxUrl.caption}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
