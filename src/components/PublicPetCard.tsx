import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  HeartHandshake,
  MapPin,
  MessageCircle,
  ShieldCheck,
  SmartphoneNfc,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  captureHighAccuracyPosition,
  getAccuracyLabel,
  HighAccuracyFix,
  MAX_GPS_ACCURACY_METERS,
} from '../lib/geolocation';
import {
  forwardGeocodeAddress,
  GeocodedPlace,
  ResolvedAddress,
  reverseGeocodeAddress,
} from '../lib/geocoding';
import {
  clampString,
  DEMO_PET,
  DEMO_PET_CODE,
  DEMO_PUBLIC_SIGHTINGS,
  formatRelativeDate,
  generateId,
  jitterCoordinates,
  sanitizePhoneForWhatsApp,
} from '../lib/utils';
import {
  FIELD_LIMITS,
  Pet,
  PET_STATUS_LABELS,
  PublicSighting,
  SightingSource,
  SIZE_LABELS,
  SPECIES_LABELS,
} from '../types';
import { HuellitasMap, MapMarkerItem } from './HuellitasMap';
import { PawMark } from './PawMark';
import { SafeImage } from './SafeImage';

interface PublicPetCardProps {
  petCode: string;
  source?: SightingSource;
  initialGpsFix?: HighAccuracyFix | null;
  onBack: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

type GeoState =
  | 'idle'
  | 'requesting'
  | 'registered'
  | 'low_accuracy'
  | 'paused'
  | 'denied'
  | 'error'
  | 'unavailable';

export function PublicPetCard({
  petCode,
  source = 'nfc',
  initialGpsFix = null,
  onBack,
  onNotify,
}: PublicPetCardProps) {
  const isDemo = petCode === DEMO_PET_CODE;

  const [pet, setPet] = useState<Pet | null>(isDemo ? DEMO_PET : null);
  const [sightings, setSightings] = useState<PublicSighting[]>(
    isDemo ? DEMO_PUBLIC_SIGHTINGS : []
  );
  const [loading, setLoading] = useState(!isDemo);
  const [notFound, setNotFound] = useState(false);

  const [geoState, setGeoState] = useState<GeoState>('idle');
  const [liveAccuracy, setLiveAccuracy] = useState<number | null>(null);
  const [liveProgress, setLiveProgress] = useState<{
    count: number;
    target: number;
    meetsThreshold: boolean;
  } | null>(null);
  const [coarseHint, setCoarseHint] = useState<HighAccuracyFix | null>(null);
  const [showPrecisionPicker, setShowPrecisionPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerSearching, setPickerSearching] = useState(false);
  const [pickerResults, setPickerResults] = useState<GeocodedPlace[]>([]);
  const [lastCoords, setLastCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    samplesCount: number;
    usedSamplesCount: number;
  } | null>(null);
  const [lastAddress, setLastAddress] = useState<ResolvedAddress | null>(null);
  const [connectedSightingId, setConnectedSightingId] = useState<string | null>(null);
  const autoRequestedRef = useRef<string | null>(null);
  const geoAbortRef = useRef<AbortController | null>(null);

  // Optional follow-up note/contact sent privately to owner
  const [finderName, setFinderName] = useState('');
  const [finderPhone, setFinderPhone] = useState('');
  const [finderMessage, setFinderMessage] = useState('');
  const [sendingNote, setSendingNote] = useState(false);
  const [noteSent, setNoteSent] = useState(false);

  // Load pet and public approximate sightings
  useEffect(() => {
    setGeoState('idle');
    setLiveAccuracy(null);
    setLiveProgress(null);
    setCoarseHint(null);
    setShowPrecisionPicker(false);
    setPickerQuery('');
    setPickerResults([]);
    setLastCoords(null);
    setLastAddress(null);
    setConnectedSightingId(null);
    setNoteSent(false);
    setFinderName('');
    setFinderPhone('');
    setFinderMessage('');
    autoRequestedRef.current = null;

    if (isDemo) {
      setPet(DEMO_PET);
      setSightings(DEMO_PUBLIC_SIGHTINGS);
      setLoading(false);
      setNotFound(false);
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setNotFound(false);
      try {
        const snap = await getDoc(doc(db, 'pets', petCode));
        if (!snap.exists()) {
          if (!cancelled) {
            setPet(null);
            setNotFound(true);
          }
          return;
        }
        const data = snap.data() as Pet;
        if (!cancelled) setPet(data);

        const sQuery = query(
          collection(db, 'pets', petCode, 'publicSightings'),
          orderBy('createdAt', 'desc'),
          limit(15)
        );
        const sSnap = await getDocs(sQuery);
        if (!cancelled) {
          const fetched = sSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PublicSighting, 'id'>),
          }));
          setSightings((prev) => {
            const seen = new Set<string>();
            const merged: PublicSighting[] = [];
            for (const item of [...fetched, ...prev]) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            }
            return merged;
          });
        }
      } catch (err) {
        if (!cancelled) {
          try {
            handleFirestoreError(err, OperationType.GET, `pets/${petCode}`);
          } catch {
            setNotFound(true);
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [petCode, isDemo]);

  const persistSightingFix = useCallback(
    async (targetPet: Pet, fix: HighAccuracyFix) => {
      if (!targetPet.alertsEnabled) {
        setGeoState('paused');
        return;
      }

      const {
        lat: exactLat,
        lng: exactLng,
        accuracy,
        samplesCount,
        usedSamplesCount,
      } = fix;
      const approx = jitterCoordinates(exactLat, exactLng);
      setLiveAccuracy(accuracy);
      setLiveProgress({
        count: samplesCount,
        target: fix.targetSamples,
        meetsThreshold: fix.meetsThreshold,
      });
      setLastCoords({ lat: exactLat, lng: exactLng, accuracy, samplesCount, usedSamplesCount });
      setCoarseHint(null);
      setShowPrecisionPicker(false);

      const resolved = await reverseGeocodeAddress(exactLat, exactLng);
      setLastAddress(resolved);

      const publicZoneLabel =
        resolved.publicArea || targetPet.approxAreaName || 'Zona cercana reportada';
      const privateZoneLabel =
        resolved.fullAddress || targetPet.approxAreaName || 'Avistamiento directo';

      if (isDemo) {
        const demoSighting: PublicSighting = {
          id: generateId('demo'),
          petCode: DEMO_PET_CODE,
          approxLat: approx.lat,
          approxLng: approx.lng,
          zoneLabel: resolved.publicArea || 'Ubicación de prueba (modo interactivo)',
          source,
          finderNote: `Avistamiento simulado · ${usedSamplesCount}/${samplesCount} lecturas GPS (±${accuracy}m).`,
          active: true,
          createdAt: Timestamp.now(),
        };
        setSightings((prev) =>
          prev.some((item) => item.id === demoSighting.id)
            ? prev
            : [demoSighting, ...prev]
        );
        setConnectedSightingId(demoSighting.id);
        setGeoState('registered');
        onNotify(
          resolved.fullAddress
            ? `GPS calibrado: ${resolved.fullAddress} (±${accuracy}m).`
            : `GPS calibrado con ${samplesCount} lecturas (±${accuracy}m) en el mapa aproximado.`,
          'success'
        );
        return;
      }

      const sightingId = generateId('av');
      try {
        const addressNote = resolved.fullAddress
          ? ` Dirección aproximada: ${resolved.fullAddress}.`
          : ' Zona sin numeración de calle (solo coordenadas GPS).';
        const batch = writeBatch(db);
        batch.set(doc(db, 'pets', targetPet.petCode, 'publicSightings', sightingId), {
          petCode: targetPet.petCode,
          approxLat: approx.lat,
          approxLng: approx.lng,
          zoneLabel: clampString(publicZoneLabel, FIELD_LIMITS.zoneLabel),
          source,
          finderNote: 'Avistamiento registrado automáticamente al escanear.',
          active: true,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, 'privateSightings', sightingId), {
          petCode: targetPet.petCode,
          petName: clampString(targetPet.name, FIELD_LIMITS.petName),
          ownerId: targetPet.ownerId,
          exactLat,
          exactLng,
          accuracyMeters: Math.max(1, Math.min(100000, accuracy)),
          zoneLabel: clampString(privateZoneLabel, FIELD_LIMITS.zoneLabel),
          source,
          finderName: '',
          finderPhone: '',
          finderMessage: clampString(
            `Avistamiento de alta precisión (${usedSamplesCount}/${samplesCount} lecturas GPS · ±${accuracy}m · ${getAccuracyLabel(accuracy)}).${addressNote}`,
            FIELD_LIMITS.finderMessage
          ),
          isRead: false,
          active: true,
          createdAt: serverTimestamp(),
        });
        await batch.commit();

        setSightings((prev) => {
          if (prev.some((item) => item.id === sightingId)) {
            return prev;
          }
          return [
            {
              id: sightingId,
              petCode: targetPet.petCode,
              approxLat: approx.lat,
              approxLng: approx.lng,
              zoneLabel: clampString(publicZoneLabel, FIELD_LIMITS.zoneLabel),
              source,
              finderNote: 'Avistamiento registrado automáticamente al escanear.',
              active: true,
              createdAt: Timestamp.now(),
            },
            ...prev,
          ];
        });
        setConnectedSightingId(sightingId);
        setGeoState('registered');
        onNotify(
          `¡Gracias! Enviamos la ubicación exacta de ${targetPet.name} (±${accuracy}m) solo a su familia.`,
          'success'
        );
      } catch (err) {
        setGeoState('error');
        try {
          handleFirestoreError(err, OperationType.CREATE, `privateSightings/${sightingId}`);
        } catch {
          onNotify('No pudimos guardar el avistamiento automático en este momento.', 'warning');
        }
      }
    },
    [isDemo, source, onNotify]
  );

  const runHighAccuracyCapture = useCallback(
    async (targetPet: Pet) => {
      if (!targetPet.alertsEnabled) {
        setGeoState('paused');
        return;
      }
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGeoState('unavailable');
        return;
      }

      geoAbortRef.current?.abort();
      const controller = new AbortController();
      geoAbortRef.current = controller;

      setGeoState('requesting');
      setLiveAccuracy(null);
      setLiveProgress(null);
      setCoarseHint(null);

      const res = await captureHighAccuracyPosition({
        targetAccuracyMeters: 12,
        maxAllowedAccuracyMeters: MAX_GPS_ACCURACY_METERS,
        minSamples: 3,
        targetSamples: 5,
        maxWaitMs: 25000,
        signal: controller.signal,
        onProgress: (partial) => {
          setLiveAccuracy(Math.round(partial.accuracy));
          setLiveProgress({
            count: partial.samplesCount,
            target: partial.targetSamples,
            meetsThreshold: partial.meetsThreshold,
          });
        },
      });

      if (controller.signal.aborted) return;

      if (!res.ok) {
        if (res.reason === 'low_accuracy') {
          setCoarseHint(res.bestCoarseFix || null);
          setGeoState('low_accuracy');
          setShowPrecisionPicker(true);
          onNotify(
            `El GPS devolvió ±${res.bestCoarseFix?.accuracy ?? '?'} m (supera ±${MAX_GPS_ACCURACY_METERS} m). Confirmá la calle o tocá el mapa para enviar una ubicación precisa.`,
            'warning'
          );
          return;
        }
        setGeoState(res.reason === 'unavailable' ? 'unavailable' : 'denied');
        return;
      }

      await persistSightingFix(targetPet, res.fix);
    },
    [persistSightingFix, onNotify]
  );

  const handlePickerSearch = async () => {
    const q = pickerQuery.trim();
    if (q.length < 4) {
      onNotify('Escribí al menos la calle, altura o barrio.', 'info');
      return;
    }
    setPickerSearching(true);
    const hits = await forwardGeocodeAddress(q);
    setPickerSearching(false);
    setPickerResults(hits);
    if (hits.length === 0) {
      onNotify('No encontramos esa dirección. Sumá el barrio o la ciudad.', 'info');
    }
  };

  const handleConfirmManualSpot = async (lat: number, lng: number) => {
    if (!pet) return;
    const confirmed: HighAccuracyFix = {
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      accuracy: 8,
      samplesCount: 1,
      usedSamplesCount: 1,
      targetSamples: 1,
      bestSingleAccuracy: 8,
      meetsThreshold: true,
      manualConfirmed: true,
      timestamp: Date.now(),
    };
    setPickerResults([]);
    await persistSightingFix(pet, confirmed);
  };

  // Use pre-captured exact GPS from "Te Encontré" if available, otherwise capture automatically
  useEffect(() => {
    if (!pet) return;
    if (autoRequestedRef.current === pet.petCode) return;
    autoRequestedRef.current = pet.petCode;
    if (initialGpsFix) {
      void persistSightingFix(pet, initialGpsFix);
    } else {
      void runHighAccuracyCapture(pet);
    }
    return () => {
      geoAbortRef.current?.abort();
    };
  }, [pet, initialGpsFix, persistSightingFix, runHighAccuracyCapture]);

  const handleSendNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!pet) return;
    if (!finderMessage.trim() && !finderPhone.trim() && !finderName.trim()) {
      onNotify('Escribí un mensaje o dejá un teléfono para avisar a su familia.', 'info');
      return;
    }

    if (isDemo) {
      setNoteSent(true);
      onNotify('Mensaje simulado correctamente (en modo real solo lo ve el dueño).', 'success');
      return;
    }

    if (!pet.alertsEnabled) {
      onNotify('Los avisos automáticos de esta mascota están pausados por su propietario.', 'info');
      return;
    }

    setSendingNote(true);
    const exactLat = lastCoords?.lat ?? pet.approxLat;
    const exactLng = lastCoords?.lng ?? pet.approxLng;
    const accuracy = lastCoords?.accuracy ?? 500;
    const approx = jitterCoordinates(exactLat, exactLng);
    const sightingId = generateId('msg');

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'pets', pet.petCode, 'publicSightings', sightingId), {
        petCode: pet.petCode,
        approxLat: approx.lat,
        approxLng: approx.lng,
        zoneLabel: clampString(
          lastAddress?.publicArea || pet.approxAreaName || 'Aviso comunitario',
          FIELD_LIMITS.zoneLabel
        ),
        source,
        finderNote: clampString(
          finderMessage ? 'Una persona dejó una nota privada para el propietario.' : 'Contacto compartido con la familia.',
          FIELD_LIMITS.finderNote
        ),
        active: true,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'privateSightings', sightingId), {
        petCode: pet.petCode,
        petName: clampString(pet.name, FIELD_LIMITS.petName),
        ownerId: pet.ownerId,
        exactLat,
        exactLng,
        accuracyMeters: Math.max(0, Math.min(100000, accuracy)),
        zoneLabel: clampString(
          lastAddress?.fullAddress || pet.approxAreaName || 'Nota de quien la encontró',
          FIELD_LIMITS.zoneLabel
        ),
        source,
        finderName: clampString(finderName, FIELD_LIMITS.finderName),
        finderPhone: clampString(finderPhone, FIELD_LIMITS.finderPhone),
        finderMessage: clampString(finderMessage, FIELD_LIMITS.finderMessage),
        isRead: false,
        active: true,
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      setNoteSent(true);
      setFinderMessage('');
      setFinderName('');
      setFinderPhone('');
      onNotify('Tu mensaje fue enviado en forma privada al propietario.', 'success');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `privateSightings/${sightingId}`);
      } catch {
        onNotify('No pudimos enviar el mensaje. Intentá nuevamente.', 'warning');
      }
    } finally {
      setSendingNote(false);
    }
  };

  const activeSightings = useMemo(
    () => sightings.filter((s) => s.active !== false),
    [sightings]
  );

  const mapMarkers: MapMarkerItem[] = useMemo(() => {
    if (!pet) return [];
    const list: MapMarkerItem[] = activeSightings.map((s) => ({
      id: s.id,
      lat: s.approxLat,
      lng: s.approxLng,
      label: `${pet.name} · ${s.zoneLabel || 'Avistamiento aproximado'}`,
      sublabel: `${formatRelativeDate(s.createdAt)} · ${s.finderNote}`,
      kind: 'approx',
      species: pet.species,
      petName: pet.name,
      pulsing: s.id === connectedSightingId || (geoState === 'registered' && s.id === activeSightings[0]?.id),
    }));
    if (list.length === 0) {
      list.push({
        id: 'area-base',
        lat: pet.approxLat,
        lng: pet.approxLng,
        label: pet.approxAreaName || 'Zona habitual aproximada',
        sublabel: 'Referencia protegida',
        kind: 'approx',
        species: pet.species,
        petName: pet.name,
        pulsing: geoState === 'requesting',
      });
    }
    return list;
  }, [pet, activeSightings, connectedSightingId, geoState]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-5 md:px-8 py-14 text-center">
        <motion.div
          animate={{ scale: [0.92, 1.08, 0.92], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          className="w-16 h-16 mx-auto rounded-3xl bg-[#E3ECE6] text-[#173F35] flex items-center justify-center mb-4"
        >
          <PawMark className="w-8 h-8" />
        </motion.div>
        <p className="font-display text-xl text-[#173F35]">Abriendo ficha HUELLITAS...</p>
      </div>
    );
  }

  if (notFound || !pet) {
    return (
      <div className="max-w-xl mx-auto px-5 py-16 text-center">
        <div className="rounded-3xl bg-white border border-[#E2DACB] p-9">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EFEAE0] text-[#173F35] flex items-center justify-center mb-4">
            <PawMark className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#173F35] mb-2">
            No encontramos el código {petCode}
          </h1>
          <p className="text-sm text-[#55665E] leading-relaxed mb-6">
            Revisá que los caracteres del collar estén bien escritos o explorá las alertas
            activas en HUELLITAS.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver a «Te Encontré»</span>
          </button>
        </div>
      </div>
    );
  }

  const canShowContact = pet.shareContactPublicly || pet.status === 'lost';
  const waPhone = sanitizePhoneForWhatsApp(pet.publicContactPhone);

  return (
    <div className="max-w-5xl mx-auto px-5 md:px-8 py-8 md:py-12 pb-24">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-[#55665E] hover:text-[#173F35] mb-6 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Volver</span>
      </button>

      {/* Gratitude Header Banner */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-[2rem] bg-[#173F35] text-[#FAF8F4] p-6 md:p-8 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
      >
        <div>
          <div className="inline-flex items-center gap-2 text-xs text-[#D5E3DA] mb-2">
            <PawMark className="w-4 h-4" />
            <span>
              {source === 'qr'
                ? 'HUELLITAS · Ficha QR'
                : source === 'nfc'
                ? 'HUELLITAS · Ficha NFC'
                : 'HUELLITAS · Ficha del collar'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{pet.petCode}</span>
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-semibold mb-1.5">
            ¡Gracias por ayudar a esta mascota!
          </h1>
          <p className="text-sm text-[#FAF8F4]/85">
            {isDemo
              ? 'Vista previa interactiva de cómo ve la ficha quien escanea el collar.'
              : `Estado actual: ${PET_STATUS_LABELS[pet.status]} · ${SPECIES_LABELS[pet.species]}`}
          </p>
        </div>

        {/* Automatic Geolocation Status Feedback */}
        <div className="rounded-2xl bg-[#FAF8F4]/12 border border-[#FAF8F4]/20 px-4 py-3 text-xs md:max-w-xs shrink-0">
          {geoState === 'requesting' && (
            <div className="flex items-center gap-2.5 text-[#FAF8F4]">
              <motion.span
                animate={{ scale: [1, 1.35, 1], opacity: [0.6, 1, 0.6] }}
                transition={{ duration: 1.2, repeat: Infinity }}
                className="w-2.5 h-2.5 rounded-full bg-[#D5E3DA] shrink-0"
              />
              <span>
                {liveProgress && liveAccuracy
                  ? liveProgress.meetsThreshold
                    ? `Calibrando GPS (${liveProgress.count}/${liveProgress.target}) · ±${liveAccuracy} m...`
                    : `Esperando señal precisa ≤${MAX_GPS_ACCURACY_METERS} m (actual ±${liveAccuracy} m)...`
                  : `Buscando señal GPS precisa (máx. ±${MAX_GPS_ACCURACY_METERS} m)...`}
              </span>
            </div>
          )}
          {geoState === 'low_accuracy' && (
            <div className="space-y-2 text-[#FAF8F4]/95">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
                <span>
                  Señal actual: <strong>±{coarseHint?.accuracy ?? '?'} m</strong> (supera el límite de ±{MAX_GPS_ACCURACY_METERS} m). No se envió al mapa para evitar errores. Confirmá la calle o el punto exacto abajo.
                </span>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void runHighAccuracyCapture(pet)}
                  className="text-[11px] font-medium text-[#D5E3DA] hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Reintentar GPS
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrecisionPicker(true)}
                  className="text-[11px] font-medium text-[#FBBF24] hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Marcar punto exacto abajo
                </button>
              </div>
            </div>
          )}
          {geoState === 'registered' && (
            <div className="space-y-2">
              <div className="flex items-start gap-2.5 text-[#FAF8F4]">
                <CheckCircle2 className="w-4 h-4 text-[#A7F3D0] shrink-0 mt-0.5" />
                <span>
                  <strong>
                    GPS registrado
                    {lastCoords
                      ? ` (±${lastCoords.accuracy} m · ${getAccuracyLabel(lastCoords.accuracy)})`
                      : ''}
                    .
                  </strong>{' '}
                  {lastAddress?.fullAddress
                    ? `${lastAddress.fullAddress}. `
                    : lastCoords && lastCoords.samplesCount > 1
                    ? `Calculado combinando ${lastCoords.usedSamplesCount} de ${lastCoords.samplesCount} ubicaciones. `
                    : ''}
                  La ubicación exacta se envió solo a su propietario.
                </span>
              </div>
              {lastCoords && lastCoords.accuracy > 15 && (
                <button
                  type="button"
                  onClick={() => void runHighAccuracyCapture(pet)}
                  className="text-[11px] font-medium text-[#D5E3DA] hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Tomar nuevas lecturas GPS para mayor exactitud
                </button>
              )}
            </div>
          )}
          {geoState === 'paused' && (
            <div className="flex items-start gap-2.5 text-[#D5E3DA]">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Los avisos automáticos están pausados porque la mascota está protegida en casa.</span>
            </div>
          )}
          {geoState === 'denied' && (
            <div className="space-y-2 text-[#FAF8F4]/90">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  No se concedió permiso GPS. Igual podés escribir por WhatsApp o dejar un aviso
                  abajo.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void runHighAccuracyCapture(pet)}
                className="text-[11px] font-medium text-[#D5E3DA] hover:text-white underline underline-offset-2 cursor-pointer"
              >
                Reintentar GPS de alta precisión
              </button>
            </div>
          )}
          {geoState === 'error' && (
            <div className="space-y-2 text-[#FAF8F4]/90">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Obtuvimos tu ubicación, pero no pudimos guardarla en el mapa ahora. Podés
                  enviarla directo por WhatsApp o reintentar.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void runHighAccuracyCapture(pet)}
                className="text-[11px] font-medium text-[#D5E3DA] hover:text-white underline underline-offset-2 cursor-pointer"
              >
                Reintentar envío de ubicación
              </button>
            </div>
          )}
          {geoState === 'unavailable' && (
            <div className="flex items-start gap-2.5 text-[#FAF8F4]/90">
              <SmartphoneNfc className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Tu navegador no admite geolocalización. Usá los contactos directos abajo.</span>
            </div>
          )}
        </div>
      </motion.div>

      {/* Main Pet Info Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08 }}
          className="group lg:col-span-5 rounded-[2rem] overflow-hidden bg-[#EFEAE0] border border-[#E2DACB] flex"
        >
          <div className="w-full aspect-[4/3] lg:aspect-auto lg:min-h-[360px] relative overflow-hidden">
            <SafeImage
              src={pet.photoUrl}
              alt={`Fotografía de ${pet.name}`}
              className="w-full h-full object-cover lg:absolute lg:inset-0 huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
              fallbackLabel={pet.name}
            />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.14 }}
          className="lg:col-span-7 bg-white border border-[#E2DACB] rounded-[2rem] p-6 md:p-8 flex flex-col justify-between"
        >
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-2">
              <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#173F35]">
                {pet.name}
              </h2>
              <span
                className={`text-xs font-semibold ${
                  pet.status === 'lost' ? 'text-[#B45309]' : 'text-[#5E8B76]'
                }`}
              >
                {PET_STATUS_LABELS[pet.status]}
              </span>
            </div>

            <p className="text-sm text-[#55665E] mb-4">
              {[
                SPECIES_LABELS[pet.species],
                pet.breed,
                SIZE_LABELS[pet.size],
                pet.color,
                pet.age,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>

            {/* Where the pet was lost */}
            <div className="inline-flex items-center gap-2 rounded-xl bg-[#FEF3E2]/80 border border-[#E7C28D] px-3.5 py-2 text-xs font-medium text-[#7C3508] mb-5">
              <MapPin className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
              <span>
                Zona donde se extravió: <strong>{pet.approxAreaName || 'Ver mapa aproximado abajo'}</strong>
              </span>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <h3 className="text-xs font-semibold text-[#173F35] mb-1">
                  Características y señas particulares
                </h3>
                <p className="text-sm text-[#1E2B26] leading-relaxed">
                  {pet.traits || 'Sin características adicionales cargadas.'}
                </p>
              </div>

              <div className="rounded-2xl bg-[#EFEAE0]/70 border border-[#E2DACB] p-4">
                <h3 className="text-xs font-semibold text-[#173F35] mb-1">
                  Cuidados especiales y salud
                </h3>
                <p className="text-sm text-[#1E2B26] leading-relaxed">
                  {pet.careNotes || 'No registra alergias ni medicación especial.'}
                </p>
              </div>

              {pet.rewardNote && (
                <p className="text-xs text-[#55665E] leading-relaxed">
                  {pet.rewardNote}
                </p>
              )}
            </div>
          </div>

          {/* Strictly Private Owner Contact: WhatsApp Only */}
          <div className="pt-5 border-t border-[#EFEAE0]">
            <h3 className="text-xs font-semibold text-[#173F35] mb-3">
              Contacto rápido y privado (WhatsApp)
            </h3>
            {canShowContact && waPhone ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                      lastCoords
                        ? `¡Hola! Encontré a ${pet.name} escaneando su collar HUELLITAS (${pet.petCode}).${
                            lastAddress?.fullAddress
                              ? ` Dirección: ${lastAddress.fullAddress}.`
                              : ''
                          } Ubicación exacta (±${lastCoords.accuracy} m): https://maps.google.com/?q=${lastCoords.lat.toFixed(6)},${lastCoords.lng.toFixed(6)}`
                        : `Hola! Encontré a ${pet.name} escaneando su collar HUELLITAS (${pet.petCode}).`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      {lastCoords
                        ? 'Enviar ubicación exacta por WhatsApp'
                        : 'Contactar por WhatsApp'}
                    </span>
                  </a>
                  <button
                    type="button"
                    disabled={geoState === 'requesting'}
                    onClick={() => void runHighAccuracyCapture(pet)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl border border-[#C9D6CE] bg-[#E3ECE6] text-[#173F35] text-xs font-medium hover:bg-[#D5E3DA] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>
                      {geoState === 'requesting'
                        ? 'Ubicando celular...'
                        : lastCoords
                        ? 'Actualizar ubicación GPS'
                        : 'Usar ubicación del celular'}
                    </span>
                  </button>
                </div>
                <p className="text-[11px] text-[#55665E]">
                  {lastCoords
                    ? `Tu mensaje incluirá${
                        lastAddress?.fullAddress ? ` «${lastAddress.fullAddress}» y` : ''
                      } el enlace exacto del mapa (±${lastCoords.accuracy} m · ${lastCoords.lat.toFixed(5)}, ${lastCoords.lng.toFixed(5)}). `
                    : ''}
                  Por privacidad, los datos personales de la familia permanecen ocultos y protegidos.
                </p>
              </div>
            ) : (
              <p className="text-sm text-[#55665E]">
                El propietario mantiene sus datos en privado. Podés enviarle un aviso confidencial
                mediante el formulario de abajo para ayudarla a volver a casa.
              </p>
            )}
          </div>
        </motion.div>
      </div>

      {/* Public Approximate Map + Private Note Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E2DACB] rounded-[2rem] p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-display text-xl font-semibold text-[#173F35]">
                Mapa público de avistamientos
              </h3>
              <p className="text-xs text-[#55665E] mt-0.5">
                Por seguridad, las zonas mostradas son aproximadas ({activeSightings.length} activos).
              </p>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#5E8B76] shrink-0" />
          </div>

          <HuellitasMap
            center={{ lat: pet.approxLat, lng: pet.approxLng }}
            zoom={14}
            mode="public"
            markers={mapMarkers}
            selectedId={connectedSightingId}
            onSelectMarker={(id) => setConnectedSightingId(id)}
            heightClass="h-72"
          />

          {/* Precision refinement picker when automatic GPS exceeds ±60 m */}
          {showPrecisionPicker && pet.alertsEnabled && (
            <div className="mt-4 rounded-2xl border border-[#E7C28D] bg-[#FEF3E2]/65 p-4 space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#7C3508]">
                  Fijá la ubicación exacta (límite ±{MAX_GPS_ACCURACY_METERS} m)
                </p>
                <p className="text-[11px] text-[#7C3508]/90 mt-0.5">
                  Tu dispositivo devolvió una lectura por red imprecisa (±{coarseHint?.accuracy ?? '?'} m). Buscá la calle y altura o tocá el lugar exacto en el mapa para avisar al dueño sin errores.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handlePickerSearch();
                    }
                  }}
                  placeholder="Ej.: Av. Santa Fe 3200, Palermo"
                  className="flex-1 h-9 px-3 rounded-xl border border-[#D4CBB9] bg-white text-xs text-[#1E2B26] focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                />
                <button
                  type="button"
                  disabled={pickerSearching}
                  onClick={() => void handlePickerSearch()}
                  className="h-9 px-3.5 rounded-xl bg-[#173F35] text-[#FAF8F4] text-xs font-medium hover:bg-[#102E26] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {pickerSearching ? 'Buscando...' : 'Buscar'}
                </button>
              </div>
              {pickerResults.length > 0 && (
                <ul className="rounded-xl border border-[#E2DACB] bg-white divide-y divide-[#EFEAE0] overflow-hidden">
                  {pickerResults.map((place, i) => (
                    <li key={`${place.lat}-${place.lng}-${i}`}>
                      <button
                        type="button"
                        onClick={() => void handleConfirmManualSpot(place.lat, place.lng)}
                        className="w-full text-left px-3 py-2 text-xs text-[#1E2B26] hover:bg-[#E3ECE6]/60 transition-colors cursor-pointer"
                      >
                        {place.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <HuellitasMap
                center={{
                  lat: coarseHint?.lat ?? pet.approxLat,
                  lng: coarseHint?.lng ?? pet.approxLng,
                }}
                zoom={15}
                mode="picker"
                markers={[]}
                onPickLocation={(coords) => void handleConfirmManualSpot(coords.lat, coords.lng)}
                heightClass="h-52"
              />
              <p className="text-[11px] text-[#7C3508]/90">
                Tocá exactamente la esquina o altura donde está {pet.name} para registrarla (±8 m) y enviársela al dueño.
              </p>
            </div>
          )}

          {pet.status === 'reunited' && activeSightings.length === 0 && (
            <p className="mt-4 rounded-2xl bg-[#E3ECE6]/70 border border-[#C9D6CE] px-4 py-3 text-xs text-[#173F35]">
              {pet.name} ya volvió a casa con su familia. Los eventos de avistamiento anteriores
              fueron retirados del mapa.
            </p>
          )}

          {activeSightings.length > 0 && (
            <ul className="mt-4 divide-y divide-[#EFEAE0]">
              {activeSightings.slice(0, 4).map((s) => (
                <li key={s.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <span className="text-[#1E2B26]">{s.zoneLabel}</span>
                  <span className="text-[#55665E] whitespace-nowrap shrink-0">
                    {formatRelativeDate(s.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#EFEAE0] border border-[#E2DACB] rounded-[2rem] p-6">
          <div className="flex items-center gap-2 text-[#173F35] mb-2">
            <HeartHandshake className="w-5 h-5 text-[#5E8B76]" />
            <h3 className="font-display text-xl font-semibold">Dejar un aviso privado</h3>
          </div>
          <p className="text-xs text-[#55665E] leading-relaxed mb-4">
            Si podés contar cómo está {pet.name} o dónde la viste, este mensaje llegará
            únicamente a su propietario.
          </p>

          {noteSent ? (
            <div className="rounded-2xl bg-white border border-[#C9D6CE] p-5 text-center">
              <CheckCircle2 className="w-8 h-8 text-[#173F35] mx-auto mb-2" />
              <p className="font-medium text-sm text-[#173F35] mb-1">
                ¡Mensaje enviado a su familia!
              </p>
              <p className="text-xs text-[#55665E]">
                Gracias por tomarte el tiempo de ayudar en HUELLITAS.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSendNote} className="space-y-3">
              <input
                type="text"
                maxLength={FIELD_LIMITS.finderName}
                value={finderName}
                onChange={(e) => setFinderName(e.target.value)}
                placeholder="Tu nombre (opcional)"
                className="w-full h-11 px-4 rounded-xl border border-[#D4CBB9] bg-white text-sm text-[#1E2B26] focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
              />
              <input
                type="tel"
                maxLength={FIELD_LIMITS.finderPhone}
                value={finderPhone}
                onChange={(e) => setFinderPhone(e.target.value)}
                placeholder="Tu teléfono o WhatsApp (opcional)"
                className="w-full h-11 px-4 rounded-xl border border-[#D4CBB9] bg-white text-sm text-[#1E2B26] focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
              />
              <textarea
                rows={3}
                maxLength={FIELD_LIMITS.finderMessage}
                value={finderMessage}
                onChange={(e) => setFinderMessage(e.target.value)}
                placeholder="Ej.: Está tranquila junto a la plaza, tiene agua."
                className="w-full p-3.5 rounded-xl border border-[#D4CBB9] bg-white text-sm text-[#1E2B26] resize-none focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#55665E] px-1">
                <span>
                  {lastCoords
                    ? `Se adjunta tu ubicación exacta (±${lastCoords.accuracy} m).`
                    : 'Sin ubicación exacta del celular adjunta.'}
                </span>
                {!lastCoords && pet.alertsEnabled && (
                  <button
                    type="button"
                    disabled={geoState === 'requesting'}
                    onClick={() => void runHighAccuracyCapture(pet)}
                    className="font-medium text-[#173F35] hover:text-[#5E8B76] underline underline-offset-2 whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {geoState === 'requesting' ? 'Ubicando...' : 'Activar GPS'}
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={sendingNote || !pet.alertsEnabled}
                className="w-full h-11 rounded-xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] disabled:opacity-55 transition-colors cursor-pointer"
              >
                {sendingNote ? 'Enviando aviso...' : 'Enviar aviso privado al dueño'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
