import { doc, getDoc } from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Lock, MapPin, QrCode, RefreshCw, Upload, X } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  findNextAvailableCode,
  getOfficialCodeSerial,
  isOfficialCode,
  TOTAL_OFFICIAL_CODES,
} from '../lib/codes';
import { db } from '../lib/firebase';
import {
  captureHighAccuracyPosition,
  getAccuracyLabel,
  MAX_GPS_ACCURACY_METERS,
} from '../lib/geolocation';
import { generateOfficialQrDataUrl } from '../lib/qrCollar';
import { PET_PHOTO_DOC_PREFIX, uploadPetPhoto } from '../lib/storage';
import {
  clampString,
  DEFAULT_MAP_CENTER,
  isValidPetCodeFormat,
  isValidPhotoUrl,
  jitterCoordinates,
  normalizePetCode,
} from '../lib/utils';
import {
  CURATED_PHOTOS,
  FIELD_LIMITS,
  Pet,
  PetPrivate,
  PetSize,
  PetSpecies,
} from '../types';
import { HuellitasMap } from './HuellitasMap';
import { MembershipCard } from './MembershipCard';
import { SafeImage } from './SafeImage';

export interface PetFormPayload {
  petCode: string;
  name: string;
  species: PetSpecies;
  breed: string;
  age: string;
  color: string;
  size: PetSize;
  traits: string;
  careNotes: string;
  photoUrl: string;
  pendingPhotoDataUrl?: string;
  publicContactName: string;
  publicContactPhone: string;
  publicContactEmail: string;
  shareContactPublicly: boolean;
  approxAreaName: string;
  approxLat: number;
  approxLng: number;
  rewardNote: string;
  exactHomeAddress: string;
  exactHomeLat: number;
  exactHomeLng: number;
  microchipId: string;
  vetName: string;
  vetPhone: string;
  privateNotes: string;
}

interface PetFormModalProps {
  open: boolean;
  ownerId: string;
  defaultContactName: string;
  defaultContactPhone?: string;
  defaultContactEmail: string;
  editingPet: Pet | null;
  editingPrivate: PetPrivate | null;
  usedPetCodes?: Set<string>;
  onClose: () => void;
  onSave: (payload: PetFormPayload, isEditing: boolean) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function PetFormModal({
  open,
  ownerId,
  defaultContactName,
  defaultContactPhone = '',
  defaultContactEmail,
  editingPet,
  editingPrivate,
  usedPetCodes,
  onClose,
  onSave,
  onNotify,
}: PetFormModalProps) {
  const isEditing = Boolean(editingPet);

  const [petCode, setPetCode] = useState('');
  const [name, setName] = useState('');
  const [species, setSpecies] = useState<PetSpecies>('perro');
  const [breed, setBreed] = useState('');
  const [age, setAge] = useState('');
  const [color, setColor] = useState('');
  const [size, setSize] = useState<PetSize>('mediano');
  const [traits, setTraits] = useState('');
  const [careNotes, setCareNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState(CURATED_PHOTOS[0].url);
  const [publicContactPhone, setPublicContactPhone] = useState('');
  const [shareContactPublicly, setShareContactPublicly] = useState(true);
  const [approxAreaName, setApproxAreaName] = useState('');
  const [rewardNote, setRewardNote] = useState('');
  const [exactHomeAddress, setExactHomeAddress] = useState('');
  const [homeCoords, setHomeCoords] = useState<{ lat: number; lng: number }>(DEFAULT_MAP_CENTER);
  const [microchipId, setMicrochipId] = useState('');
  const [vetName, setVetName] = useState('');
  const [vetPhone, setVetPhone] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');

  const [photoPreview, setPhotoPreview] = useState(CURATED_PHOTOS[0].url);
  const [pendingPhotoDataUrl, setPendingPhotoDataUrl] = useState<string | undefined>(undefined);
  const [codeStatus, setCodeStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [previewQrUrl, setPreviewQrUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [calibratingGps, setCalibratingGps] = useState(false);
  const [gpsProgress, setGpsProgress] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const normalizedPreviewCode = normalizePetCode(petCode);
  const officialSerial = getOfficialCodeSerial(normalizedPreviewCode);

  const usedPetCodesRef = useRef(usedPetCodes);
  usedPetCodesRef.current = usedPetCodes;
  const lastResetKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      lastResetKeyRef.current = null;
      return;
    }
    const resetKey = editingPet ? `edit:${editingPet.petCode}` : 'create';
    if (lastResetKeyRef.current === resetKey) return;
    lastResetKeyRef.current = resetKey;

    setError('');
    if (editingPet) {
      setPetCode(editingPet.petCode);
      setName(editingPet.name);
      setSpecies(editingPet.species);
      setBreed(editingPet.breed);
      setAge(editingPet.age);
      setColor(editingPet.color);
      setSize(editingPet.size);
      setTraits(editingPet.traits);
      setCareNotes(editingPet.careNotes);
      setPhotoUrl(editingPet.photoUrl);
      setPhotoPreview(editingPet.photoUrl);
      setPendingPhotoDataUrl(undefined);
      setCodeStatus('idle');
      setPublicContactPhone(editingPet.publicContactPhone);
      setShareContactPublicly(editingPet.shareContactPublicly);
      setApproxAreaName(editingPet.approxAreaName);
      setRewardNote(editingPet.rewardNote);
      setExactHomeAddress(editingPrivate?.exactHomeAddress || '');
      setHomeCoords({
        lat: editingPrivate?.exactHomeLat ?? editingPet.approxLat ?? DEFAULT_MAP_CENTER.lat,
        lng: editingPrivate?.exactHomeLng ?? editingPet.approxLng ?? DEFAULT_MAP_CENTER.lng,
      });
      setMicrochipId(editingPrivate?.microchipId || '');
      setVetName(editingPrivate?.vetName || '');
      setVetPhone(editingPrivate?.vetPhone || '');
      setPrivateNotes(editingPrivate?.privateNotes || '');
    } else {
      const suggested = findNextAvailableCode(usedPetCodesRef.current || new Set());
      setPetCode(suggested ? suggested.code : '');
      setName('');
      setSpecies('perro');
      setBreed('');
      setAge('');
      setColor('');
      setSize('mediano');
      setTraits('');
      setCareNotes('');
      setPhotoUrl(CURATED_PHOTOS[0].url);
      setPhotoPreview(CURATED_PHOTOS[0].url);
      setPendingPhotoDataUrl(undefined);
      setCodeStatus('idle');
      setPublicContactPhone(defaultContactPhone);
      setShareContactPublicly(true);
      setApproxAreaName('');
      setRewardNote('');
      setExactHomeAddress('');
      setHomeCoords(DEFAULT_MAP_CENTER);
      setMicrochipId('');
      setVetName('');
      setVetPhone('');
      setPrivateNotes('');
    }
  }, [open, editingPet, editingPrivate, defaultContactPhone]);

  // Real-time check that the chosen collar code is not already used
  useEffect(() => {
    if (!open || isEditing) return;
    const normalized = normalizePetCode(petCode);
    if (!normalized) {
      setCodeStatus('idle');
      return;
    }
    if (!isValidPetCodeFormat(normalized)) {
      setCodeStatus('invalid');
      return;
    }
    let cancelled = false;
    setCodeStatus('checking');
    const timer = window.setTimeout(async () => {
      try {
        const [petSnap, codeSnap] = await Promise.all([
          getDoc(doc(db, 'pets', normalized)),
          getDoc(doc(db, 'collarCodes', normalized)),
        ]);
        if (!cancelled) {
          setCodeStatus(petSnap.exists() || codeSnap.exists() ? 'taken' : 'available');
        }
      } catch {
        if (!cancelled) setCodeStatus('available');
      }
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, isEditing, petCode]);

  // Live preview of the deterministic pre-established QR assigned to this collar code
  useEffect(() => {
    if (!open || !isValidPetCodeFormat(normalizedPreviewCode)) {
      setPreviewQrUrl('');
      return;
    }
    let active = true;
    generateOfficialQrDataUrl(normalizedPreviewCode, 280)
      .then((url) => {
        if (active) setPreviewQrUrl(url);
      })
      .catch(() => {
        if (active) setPreviewQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, normalizedPreviewCode]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so the user can re-select the exact same file if needed
    e.target.value = '';
    if (!file) return;
    const normalized = normalizePetCode(petCode);
    if (!isValidPetCodeFormat(normalized)) {
      onNotify('Primero ingresá o elegí un código válido para el collar.', 'info');
      return;
    }
    setUploading(true);
    const result = await uploadPetPhoto(file, ownerId, normalized);
    setUploading(false);
    if ('photoUrl' in result) {
      setPhotoUrl(result.photoUrl);
      setPhotoPreview(result.previewUrl);
      setPendingPhotoDataUrl(result.pendingDataUrl);
      onNotify(
        result.usedStorage
          ? 'Fotografía de tu mascota subida correctamente.'
          : 'Fotografía cargada y optimizada para guardar con la ficha.',
        'success'
      );
    } else {
      onNotify(result.error, 'warning');
    }
  };

  const handleUseMyGps = async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Tu navegador no admite geolocalización.', 'warning');
      return;
    }
    setCalibratingGps(true);
    setGpsProgress(`GPS ≤${MAX_GPS_ACCURACY_METERS}m`);
    const res = await captureHighAccuracyPosition({
      targetAccuracyMeters: 12,
      maxAllowedAccuracyMeters: MAX_GPS_ACCURACY_METERS,
      minSamples: 3,
      targetSamples: 5,
      maxWaitMs: 25000,
      onProgress: (partial) => {
        if (partial.meetsThreshold) {
          setHomeCoords({
            lat: partial.lat,
            lng: partial.lng,
          });
          setGpsProgress(
            `GPS ${partial.samplesCount}/${partial.targetSamples} · ±${partial.accuracy}m`
          );
        } else {
          setGpsProgress(`Esperando ≤${MAX_GPS_ACCURACY_METERS}m (±${partial.accuracy}m)`);
        }
      },
    });
    setCalibratingGps(false);
    setGpsProgress('');
    if (res.ok) {
      setHomeCoords({
        lat: res.fix.lat,
        lng: res.fix.lng,
      });
      onNotify(
        `Ubicación fijada con ${res.fix.usedSamplesCount}/${res.fix.samplesCount} lecturas GPS (±${res.fix.accuracy} m · ${getAccuracyLabel(res.fix.accuracy)}).`,
        'success'
      );
    } else if (res.reason === 'low_accuracy') {
      if (res.bestCoarseFix) {
        setHomeCoords({
          lat: res.bestCoarseFix.lat,
          lng: res.bestCoarseFix.lng,
        });
      }
      onNotify(
        `Tu dispositivo devolvió ±${res.bestCoarseFix?.accuracy ?? '?'} m (supera ±${MAX_GPS_ACCURACY_METERS} m). Acercá y tocá tu cuadra exacta en el mapa.`,
        'warning'
      );
    } else {
      onNotify('No pudimos obtener tu ubicación GPS exacta (≤60 m). Tocá directamente el mapa.', 'warning');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(name, FIELD_LIMITS.petName);
    if (!cleanName) {
      setError('Ingresá el nombre de tu mascota.');
      return;
    }
    const finalCode = isEditing ? editingPet!.petCode : normalizePetCode(petCode);
    if (!isValidPetCodeFormat(finalCode)) {
      setError('Ingresá un código de collar válido (mínimo 4 caracteres, letras/números y guiones).');
      return;
    }
    if (!isEditing && codeStatus === 'taken') {
      setError(`El código ${finalCode} ya está siendo usado por otra mascota. Ingresá otro código disponible.`);
      return;
    }
    if (!isValidPhotoUrl(photoUrl)) {
      setError('La URL de la fotografía debe comenzar con https:// o ser de la galería.');
      return;
    }

    setError('');
    setSaving(true);

    // Authoritative uniqueness check before creating a new pet with a collar code
    if (!isEditing) {
      try {
        const [petSnap, codeSnap] = await Promise.all([
          getDoc(doc(db, 'pets', finalCode)),
          getDoc(doc(db, 'collarCodes', finalCode)),
        ]);
        if (petSnap.exists() || codeSnap.exists()) {
          setCodeStatus('taken');
          setError(`El código ${finalCode} ya está siendo usado por otra mascota. Ingresá otro código disponible.`);
          setSaving(false);
          return;
        }
      } catch {
        // Proceed; Firestore security rules still enforce uniqueness atomically
      }
    }

    const finalPhotoUrl = pendingPhotoDataUrl
      ? `${PET_PHOTO_DOC_PREFIX}${finalCode}`
      : clampString(photoUrl, FIELD_LIMITS.photoUrl);
    const approx = jitterCoordinates(homeCoords.lat, homeCoords.lng);

    try {
      await onSave(
        {
          petCode: finalCode,
          name: cleanName,
          species,
          breed: clampString(breed, FIELD_LIMITS.breed),
          age: clampString(age, FIELD_LIMITS.age),
          color: clampString(color, FIELD_LIMITS.color),
          size,
          traits: clampString(traits, FIELD_LIMITS.traits),
          careNotes: clampString(careNotes, FIELD_LIMITS.careNotes),
          photoUrl: finalPhotoUrl,
          pendingPhotoDataUrl,
          publicContactName: '',
          publicContactPhone: clampString(publicContactPhone, FIELD_LIMITS.publicContactPhone),
          publicContactEmail: '',
          shareContactPublicly,
          approxAreaName: clampString(approxAreaName, FIELD_LIMITS.approxAreaName),
          approxLat: approx.lat,
          approxLng: approx.lng,
          rewardNote: clampString(rewardNote, FIELD_LIMITS.rewardNote),
          exactHomeAddress: clampString(exactHomeAddress, FIELD_LIMITS.exactHomeAddress),
          exactHomeLat: homeCoords.lat,
          exactHomeLng: homeCoords.lng,
          microchipId: clampString(microchipId, FIELD_LIMITS.microchipId),
          vetName: clampString(vetName, FIELD_LIMITS.vetName),
          vetPhone: clampString(vetPhone, FIELD_LIMITS.vetPhone),
          privateNotes: clampString(privateNotes, FIELD_LIMITS.privateNotes),
        },
        isEditing
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED')) {
        setError(
          'No tenés permisos para guardar esta ficha. Si te registraste con correo y contraseña, confirmá primero tu correo electrónico.'
        );
      } else {
        setError('No pudimos guardar la ficha en Firestore. Revisá tu conexión e intentá nuevamente.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#0E6E68]/45 backdrop-blur-xs md:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 md:p-8 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#14857C] mb-1">
                  <span>HUELLITAS · Identificación del collar</span>
                </div>
                <h2 className="font-display text-2xl font-semibold text-[#0E6E68]">
                  {isEditing ? `Editar ficha de ${editingPet?.name}` : 'Registrar nueva mascota'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar formulario"
                className="p-2 rounded-full text-[#63564E] hover:bg-[#F8EFE4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mb-5 rounded-2xl border border-[#F4B8AE] bg-[#FFF0EC] px-4 py-3 text-xs text-[#8F2C20]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Collar Code & Pre-established QR Activation section */}
              <div className="rounded-2xl bg-[#E0F4F1]/75 border border-[#9FD5CC] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
                  <div className="flex-1 min-w-0 w-full space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#0E6E68]">
                        Código alfanumérico impreso en el collar *
                      </label>
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = findNextAvailableCode(usedPetCodes || new Set());
                            if (next) setPetCode(next.code);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0E6E68] hover:underline cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Usar código disponible sugerido</span>
                        </button>
                      )}
                    </div>
                    <input
                      required
                      type="text"
                      disabled={isEditing}
                      maxLength={FIELD_LIMITS.petCodeMax}
                      value={petCode}
                      onChange={(e) => setPetCode(e.target.value.toUpperCase())}
                      placeholder="Ej.: HL-0001-XXXX"
                      className="w-full h-11 px-4 rounded-xl border border-[#9FD5CC] bg-white font-mono text-sm font-semibold tracking-wider text-[#0E6E68] disabled:bg-[#F8EFE4] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                    {officialSerial > 0 && (
                      <p className="text-[11px] font-semibold text-[#0E6E68] flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-[#14857C] shrink-0" />
                        <span>
                          Código oficial #{String(officialSerial).padStart(4, '0')} de{' '}
                          {TOTAL_OFFICIAL_CODES.toLocaleString('es-AR')} · QR preestablecido listo
                        </span>
                      </p>
                    )}
                    {!isEditing && (
                      <p className="text-[11px]">
                        {codeStatus === 'checking' && (
                          <span className="text-[#63564E]">Verificando disponibilidad del código...</span>
                        )}
                        {codeStatus === 'available' && (
                          <span className="inline-flex items-center gap-1 text-[#0E6E68] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#14857C]" />
                            {isOfficialCode(petCode)
                              ? 'Código oficial disponible: su QR se activará al guardar.'
                              : 'Código disponible para registrar.'}
                          </span>
                        )}
                        {codeStatus === 'taken' && (
                          <span className="text-[#B33628] font-medium">
                            Este código ya está asignado a otra mascota. Revisá el collar o elegí otro.
                          </span>
                        )}
                        {codeStatus === 'invalid' && (
                          <span className="text-[#B33628]">
                            Usá entre 4 y 32 caracteres (solo letras, números y guiones).
                          </span>
                        )}
                      </p>
                    )}
                    <p className="text-[11px] text-[#63564E] flex items-start gap-1.5 leading-snug">
                      <Lock className="w-3.5 h-3.5 text-[#D44A3A] shrink-0 mt-0.5" />
                      <span>
                        Al guardar los datos de tu mascota se activa este QR preestablecido.{' '}
                        <strong>Solo vos (rol «Soy Dueño»)</strong> podrás descargarlo para
                        adherirlo en la parte de atrás del collar.
                      </span>
                    </p>
                  </div>

                  {/* Pre-established QR live preview (locked for download until saved) */}
                  <div className="shrink-0 self-center sm:self-auto bg-white border border-[#9FD5CC] rounded-2xl p-2.5 text-center w-32">
                    {previewQrUrl ? (
                      <img
                        src={previewQrUrl}
                        alt={`Vista previa del QR oficial ${normalizedPreviewCode}`}
                        className={`w-24 h-24 mx-auto rounded-lg transition-opacity ${
                          codeStatus === 'taken' ? 'opacity-25 grayscale' : 'opacity-95'
                        }`}
                      />
                    ) : (
                      <div className="w-24 h-24 mx-auto rounded-lg bg-[#F8EFE4] flex items-center justify-center text-[#14857C]/60">
                        <QrCode className="w-8 h-8" />
                      </div>
                    )}
                    <p className="text-[10px] font-semibold text-[#0E6E68] mt-1.5 leading-tight">
                      {isEditing ? 'QR asignado' : 'QR preestablecido'}
                    </p>
                    <p className="text-[9px] text-[#63564E] leading-tight">
                      {isEditing ? 'Listo en NFC y QR' : 'Se activa al guardar'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Photo section */}
              <div className="rounded-2xl bg-white border border-[#E8D9C8] p-5">
                <h3 className="text-xs font-semibold text-[#0E6E68] mb-3">
                  Fotografía de tu mascota
                </h3>
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-28 h-28 rounded-2xl overflow-hidden bg-[#F8EFE4] border border-[#E8D9C8] shrink-0">
                    <SafeImage
                      src={photoPreview}
                      alt="Vista previa"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-3 w-full">
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploading ? 'Cargando foto...' : 'Cargar foto desde tu dispositivo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleFileChange(e)}
                          className="hidden"
                          disabled={uploading}
                        />
                      </label>
                      {CURATED_PHOTOS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setPhotoUrl(preset.url);
                            setPhotoPreview(preset.url);
                            setPendingPhotoDataUrl(undefined);
                          }}
                          className={`w-11 h-11 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                            photoUrl === preset.url
                              ? 'border-[#0E6E68] scale-105 shadow-xs'
                              : 'border-transparent opacity-80 hover:opacity-100'
                          }`}
                          title={preset.label}
                        >
                          <img
                            src={preset.url}
                            alt={preset.label}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.photoUrl}
                      value={pendingPhotoDataUrl ? '' : photoUrl}
                      onChange={(e) => {
                        setPhotoUrl(e.target.value);
                        setPhotoPreview(e.target.value);
                        setPendingPhotoDataUrl(undefined);
                      }}
                      placeholder={
                        pendingPhotoDataUrl
                          ? 'Foto local lista para guardar con la ficha'
                          : 'O pegá una URL HTTPS de fotografía'
                      }
                      className="w-full h-10 px-3.5 rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] text-xs text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>
              </div>

              {/* Public profile fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">Nombre *</label>
                  <input
                    required
                    type="text"
                    maxLength={FIELD_LIMITS.petName}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej.: Luna"
                    className="w-full h-11 px-4 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">Especie</label>
                  <select
                    value={species}
                    onChange={(e) => setSpecies(e.target.value as PetSpecies)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  >
                    <option value="perro">Perro</option>
                    <option value="gato">Gato</option>
                    <option value="otro">Otra mascota (lorito, tortuga, conejo, ave, etc.)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                    {species === 'otro' ? 'Tipo o especie / raza' : 'Raza'}
                  </label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.breed}
                    value={breed}
                    onChange={(e) => setBreed(e.target.value)}
                    placeholder={
                      species === 'otro'
                        ? 'Ej.: Lorito, tortuga terrestre, conejo...'
                        : 'Ej.: Mestizo / Golden'
                    }
                    className="w-full h-11 px-4 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">Tamaño</label>
                  <select
                    value={size}
                    onChange={(e) => setSize(e.target.value as PetSize)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  >
                    <option value="pequeño">Pequeño</option>
                    <option value="mediano">Mediano</option>
                    <option value="grande">Grande</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">Color</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.color}
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Ej.: Dorado claro"
                    className="w-full h-11 px-4 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">Edad</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.age}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="Ej.: 3 años"
                    className="w-full h-11 px-4 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                    Características y señas particulares (visible al escanear)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.traits}
                    value={traits}
                    onChange={(e) => setTraits(e.target.value)}
                    placeholder="Ej.: Mancha blanca en el pecho, collar verde con medalla de bronce."
                    className="w-full p-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                    Cuidados especiales, alergias o medicación (visible al escanear)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.careNotes}
                    value={careNotes}
                    onChange={(e) => setCareNotes(e.target.value)}
                    placeholder="Ej.: Alérgico al pollo, muy dócil, necesita agua fresca."
                    className="w-full p-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
              </div>

              {/* Public Contact (WhatsApp only — user identity stays 100% private) */}
              <div className="rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-xs font-semibold text-[#0E6E68]">
                      Contacto en la tarjeta pública (solo WhatsApp)
                    </h3>
                    <p className="text-[11px] text-[#63564E]">
                      Tu nombre, correo y dirección son 100% privados y nunca se muestran a otros
                      usuarios. En la ficha solo se verá la foto, el nombre de la mascota, sus
                      características, dónde se extravió y el botón de WhatsApp.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-[#0E6E68] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={shareContactPublicly}
                      onChange={(e) => setShareContactPublicly(e.target.checked)}
                      className="rounded border-[#0E6E68] text-[#0E6E68]"
                    />
                    <span>Mostrar siempre</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.publicContactPhone}
                    value={publicContactPhone}
                    onChange={(e) => setPublicContactPhone(e.target.value)}
                    placeholder="WhatsApp (ej.: +54 9 11 ...)"
                    aria-label="Número de WhatsApp de contacto"
                    className="h-10 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.approxAreaName}
                    value={approxAreaName}
                    onChange={(e) => setApproxAreaName(e.target.value)}
                    placeholder="¿Dónde se extravió? (barrio / zona)"
                    aria-label="Zona aproximada donde se extravió"
                    className="h-10 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>

                <input
                  type="text"
                  maxLength={FIELD_LIMITS.rewardNote}
                  value={rewardNote}
                  onChange={(e) => setRewardNote(e.target.value)}
                  placeholder="Nota adicional para ayudar a ubicarla (opcional)"
                  className="w-full h-10 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-xs focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                />
              </div>

              {/* Private Home Location (stored ONLY in petPrivate) */}
              <div className="rounded-2xl bg-white border border-[#E8D9C8] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-[#0E6E68]">
                      Datos privados y ubicación exacta del hogar (solo vos)
                    </h3>
                    <p className="text-[11px] text-[#63564E]">
                      Nunca se muestran al público. HUELLITAS desplaza la posición para el mapa público aproximado.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={calibratingGps}
                    onClick={() => void handleUseMyGps()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E0F4F1] text-[#0E6E68] text-xs font-medium hover:bg-[#BCE6DF] disabled:opacity-65 shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{calibratingGps ? gpsProgress || 'Calibrando GPS...' : 'Usar mi GPS exacto'}</span>
                  </button>
                </div>

                <HuellitasMap
                  center={homeCoords}
                  zoom={14}
                  mode="picker"
                  onPickLocation={(coords) => setHomeCoords(coords)}
                  markers={[
                    {
                      id: 'home-pick',
                      lat: homeCoords.lat,
                      lng: homeCoords.lng,
                      label: 'Ubicación exacta del hogar',
                      sublabel: 'Privada en HUELLITAS',
                      kind: 'home',
                    },
                  ]}
                  heightClass="h-52"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.exactHomeAddress}
                    value={exactHomeAddress}
                    onChange={(e) => setExactHomeAddress(e.target.value)}
                    placeholder="Dirección exacta privada"
                    className="h-10 px-3.5 rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.microchipId}
                    value={microchipId}
                    onChange={(e) => setMicrochipId(e.target.value)}
                    placeholder="Número de microchip (privado)"
                    className="h-10 px-3.5 rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.vetName}
                    value={vetName}
                    onChange={(e) => setVetName(e.target.value)}
                    placeholder="Veterinaria de confianza"
                    className="h-10 px-3.5 rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] text-xs focus:outline-none"
                  />
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.vetPhone}
                    value={vetPhone}
                    onChange={(e) => setVetPhone(e.target.value)}
                    placeholder="Teléfono veterinario"
                    className="h-10 px-3.5 rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] text-xs focus:outline-none"
                  />
                </div>

                {/* Fixed private monthly membership contribution card (Soy Dueño only) */}
                <div className="pt-2">
                  <MembershipCard compact onNotify={onNotify} />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-sm font-medium text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-6 py-2.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {saving
                    ? 'Guardando...'
                    : isEditing
                    ? 'Guardar cambios'
                    : 'Registrar en HUELLITAS'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
