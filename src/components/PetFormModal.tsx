import { AnimatePresence, motion } from 'framer-motion';
import { MapPin, RefreshCw, Upload, X } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import { uploadPetPhoto } from '../lib/storage';
import {
  clampString,
  DEFAULT_MAP_CENTER,
  generatePetCode,
  isValidPhotoUrl,
  jitterCoordinates,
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
  const [publicContactName, setPublicContactName] = useState('');
  const [publicContactPhone, setPublicContactPhone] = useState('');
  const [publicContactEmail, setPublicContactEmail] = useState('');
  const [shareContactPublicly, setShareContactPublicly] = useState(true);
  const [approxAreaName, setApproxAreaName] = useState('');
  const [rewardNote, setRewardNote] = useState('');
  const [exactHomeAddress, setExactHomeAddress] = useState('');
  const [homeCoords, setHomeCoords] = useState<{ lat: number; lng: number }>(DEFAULT_MAP_CENTER);
  const [microchipId, setMicrochipId] = useState('');
  const [vetName, setVetName] = useState('');
  const [vetPhone, setVetPhone] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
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
      setPublicContactName(editingPet.publicContactName);
      setPublicContactPhone(editingPet.publicContactPhone);
      setPublicContactEmail(editingPet.publicContactEmail);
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
      setPetCode(generatePetCode());
      setName('');
      setSpecies('perro');
      setBreed('');
      setAge('');
      setColor('');
      setSize('mediano');
      setTraits('');
      setCareNotes('');
      setPhotoUrl(CURATED_PHOTOS[0].url);
      setPublicContactName(defaultContactName);
      setPublicContactPhone(defaultContactPhone);
      setPublicContactEmail(defaultContactEmail);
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
  }, [open, editingPet, editingPrivate, defaultContactName, defaultContactPhone, defaultContactEmail]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const code = petCode || generatePetCode(name);
    const result = await uploadPetPhoto(file, ownerId, code);
    setUploading(false);
    if ('url' in result) {
      setPhotoUrl(result.url);
      onNotify('Fotografía subida a Firebase Storage.', 'success');
    } else {
      onNotify(result.error, 'warning');
    }
  };

  const handleUseMyGps = () => {
    if (!navigator.geolocation) {
      onNotify('Tu navegador no admite geolocalización.', 'warning');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHomeCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        onNotify('Ubicación del hogar fijada en el mapa privado.', 'success');
      },
      () => onNotify('No pudimos obtener tu ubicación. Tocá directamente el mapa.', 'warning')
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = clampString(name, FIELD_LIMITS.petName);
    if (!cleanName) {
      setError('Ingresá el nombre de tu mascota.');
      return;
    }
    if (!isValidPhotoUrl(photoUrl)) {
      setError('La URL de la fotografía debe comenzar con https:// o ser de la galería.');
      return;
    }

    setError('');
    setSaving(true);
    const finalCode = isEditing ? editingPet!.petCode : petCode || generatePetCode(cleanName);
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
          photoUrl: clampString(photoUrl, FIELD_LIMITS.photoUrl),
          publicContactName: clampString(publicContactName, FIELD_LIMITS.publicContactName),
          publicContactPhone: clampString(publicContactPhone, FIELD_LIMITS.publicContactPhone),
          publicContactEmail: clampString(publicContactEmail, FIELD_LIMITS.publicContactEmail),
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
    } catch {
      setError('No pudimos guardar la ficha en Firestore. Revisá tu conexión e intentá nuevamente.');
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
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#173F35]/45 backdrop-blur-xs md:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl bg-[#FAF8F4] border border-[#E2DACB] p-6 md:p-8 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#5E8B76] mb-1">
                  <span>HUELLITAS · Código para el collar:</span>
                  <span className="font-mono font-semibold text-[#173F35]">{petCode}</span>
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => setPetCode(generatePetCode(name))}
                      className="inline-flex items-center gap-1 text-[11px] text-[#5E8B76] hover:text-[#173F35] underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Generar otro</span>
                    </button>
                  )}
                </div>
                <h2 className="font-display text-2xl font-semibold text-[#173F35]">
                  {isEditing ? `Editar ficha de ${editingPet?.name}` : 'Registrar nueva mascota'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar formulario"
                className="p-2 rounded-full text-[#55665E] hover:bg-[#EFEAE0] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mb-5 rounded-2xl border border-[#E7C28D] bg-[#FEF3E2] px-4 py-3 text-xs text-[#7C3508]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Photo section */}
              <div className="rounded-2xl bg-white border border-[#E2DACB] p-5">
                <h3 className="text-xs font-semibold text-[#173F35] mb-3">
                  Fotografía principal
                </h3>
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-28 h-28 rounded-2xl overflow-hidden bg-[#EFEAE0] border border-[#E2DACB] shrink-0">
                    <SafeImage
                      src={photoUrl}
                      alt="Vista previa"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 space-y-3 w-full">
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#E3ECE6] text-[#173F35] text-xs font-medium hover:bg-[#D5E3DA] cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploading ? 'Subiendo...' : 'Subir foto'}</span>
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
                          onClick={() => setPhotoUrl(preset.url)}
                          className={`w-9 h-9 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                            photoUrl === preset.url
                              ? 'border-[#173F35] scale-105'
                              : 'border-transparent opacity-75 hover:opacity-100'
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
                      value={photoUrl}
                      onChange={(e) => setPhotoUrl(e.target.value)}
                      placeholder="O pegá una URL HTTPS de fotografía"
                      className="w-full h-10 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF8F4] text-xs text-[#1E2B26] focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                    />
                  </div>
                </div>
              </div>

              {/* Public profile fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">Nombre *</label>
                  <input
                    required
                    type="text"
                    maxLength={FIELD_LIMITS.petName}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!isEditing && !name) {
                        setPetCode(generatePetCode(e.target.value));
                      }
                    }}
                    placeholder="Ej.: Luna"
                    className="w-full h-11 px-4 rounded-xl border border-[#D4CBB9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">Especie</label>
                  <select
                    value={species}
                    onChange={(e) => setSpecies(e.target.value as PetSpecies)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  >
                    <option value="perro">Perro</option>
                    <option value="gato">Gato</option>
                    <option value="otro">Otra mascota</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">Raza</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.breed}
                    value={breed}
                    onChange={(e) => setBreed(e.target.value)}
                    placeholder="Ej.: Mestizo / Golden"
                    className="w-full h-11 px-4 rounded-xl border border-[#D4CBB9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">Tamaño</label>
                  <select
                    value={size}
                    onChange={(e) => setSize(e.target.value as PetSize)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  >
                    <option value="pequeño">Pequeño</option>
                    <option value="mediano">Mediano</option>
                    <option value="grande">Grande</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">Color</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.color}
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Ej.: Dorado claro"
                    className="w-full h-11 px-4 rounded-xl border border-[#D4CBB9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">Edad</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.age}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="Ej.: 3 años"
                    className="w-full h-11 px-4 rounded-xl border border-[#D4CBB9] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">
                    Características y señas particulares (visible al escanear)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.traits}
                    value={traits}
                    onChange={(e) => setTraits(e.target.value)}
                    placeholder="Ej.: Mancha blanca en el pecho, collar verde con medalla de bronce."
                    className="w-full p-3.5 rounded-xl border border-[#D4CBB9] bg-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#173F35] mb-1">
                    Cuidados especiales, alergias o medicación (visible al escanear)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.careNotes}
                    value={careNotes}
                    onChange={(e) => setCareNotes(e.target.value)}
                    placeholder="Ej.: Alérgico al pollo, muy dócil, necesita agua fresca."
                    className="w-full p-3.5 rounded-xl border border-[#D4CBB9] bg-white text-sm resize-none focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
                  />
                </div>
              </div>

              {/* Public Contact */}
              <div className="rounded-2xl bg-[#EFEAE0]/70 border border-[#E2DACB] p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-xs font-semibold text-[#173F35]">
                      Contacto visible al escanear el collar
                    </h3>
                    <p className="text-[11px] text-[#55665E]">
                      Si la mascota está marcada como «Perdida», se mostrará para facilitar su regreso.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs text-[#173F35] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={shareContactPublicly}
                      onChange={(e) => setShareContactPublicly(e.target.checked)}
                      className="rounded border-[#173F35] text-[#173F35]"
                    />
                    <span>Mostrar siempre</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.publicContactName}
                    value={publicContactName}
                    onChange={(e) => setPublicContactName(e.target.value)}
                    placeholder="Nombre de contacto"
                    className="h-10 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-xs focus:outline-none"
                  />
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.publicContactPhone}
                    value={publicContactPhone}
                    onChange={(e) => setPublicContactPhone(e.target.value)}
                    placeholder="Teléfono / WhatsApp"
                    className="h-10 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-xs focus:outline-none"
                  />
                  <input
                    type="email"
                    maxLength={FIELD_LIMITS.publicContactEmail}
                    value={publicContactEmail}
                    onChange={(e) => setPublicContactEmail(e.target.value)}
                    placeholder="Correo electrónico"
                    className="h-10 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-xs focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.approxAreaName}
                    value={approxAreaName}
                    onChange={(e) => setApproxAreaName(e.target.value)}
                    placeholder="Barrio / zona aproximada (público)"
                    className="h-10 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.rewardNote}
                    value={rewardNote}
                    onChange={(e) => setRewardNote(e.target.value)}
                    placeholder="Nota adicional o agradecimiento (opcional)"
                    className="h-10 px-3.5 rounded-xl border border-[#D4CBB9] bg-white text-xs focus:outline-none"
                  />
                </div>
              </div>

              {/* Private Home Location (stored ONLY in petPrivate) */}
              <div className="rounded-2xl bg-white border border-[#E2DACB] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold text-[#173F35]">
                      Datos privados y ubicación exacta del hogar (solo vos)
                    </h3>
                    <p className="text-[11px] text-[#55665E]">
                      Nunca se muestran al público. HUELLITAS desplaza la posición para el mapa público aproximado.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseMyGps}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E3ECE6] text-[#173F35] text-xs font-medium hover:bg-[#D5E3DA] shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Usar mi GPS</span>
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
                    className="h-10 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF8F4] text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.microchipId}
                    value={microchipId}
                    onChange={(e) => setMicrochipId(e.target.value)}
                    placeholder="Número de microchip (privado)"
                    className="h-10 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF8F4] text-xs focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.vetName}
                    value={vetName}
                    onChange={(e) => setVetName(e.target.value)}
                    placeholder="Veterinaria de confianza"
                    className="h-10 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF8F4] text-xs focus:outline-none"
                  />
                  <input
                    type="tel"
                    maxLength={FIELD_LIMITS.vetPhone}
                    value={vetPhone}
                    onChange={(e) => setVetPhone(e.target.value)}
                    placeholder="Teléfono veterinario"
                    className="h-10 px-3.5 rounded-xl border border-[#E2DACB] bg-[#FAF8F4] text-xs focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl border border-[#E2DACB] bg-white text-sm font-medium text-[#55665E] hover:text-[#173F35] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  className="px-6 py-2.5 rounded-xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] disabled:opacity-60 transition-colors cursor-pointer"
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
