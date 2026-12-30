import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Crosshair,
  MapPin,
  MessageCircle,
  Search,
  SmartphoneNfc,
  Sparkles,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  captureHighAccuracyPosition,
  getAccuracyLabel,
  HighAccuracyFix,
} from '../lib/geolocation';
import { isWebNfcSupported, startNfcScan } from '../lib/nfc';
import {
  DEMO_PET_CODE,
  isValidPetCodeFormat,
  normalizePetCode,
  sanitizePhoneForWhatsApp,
} from '../lib/utils';
import { Pet, PetSpecies, SPECIES_LABELS } from '../types';
import { HuellitasMap } from './HuellitasMap';
import { PawMark } from './PawMark';
import { SafeImage } from './SafeImage';

interface FinderViewProps {
  onOpenPetCode: (
    code: string,
    source?: 'nfc' | 'qr' | 'web',
    gpsFix?: HighAccuracyFix | null
  ) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  entrySource?: 'nfc' | 'qr' | 'web';
  autoFocusCode?: boolean;
}

export function FinderView({
  onOpenPetCode,
  onNotify,
  entrySource = 'web',
  autoFocusCode = false,
}: FinderViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [scanningNfc, setScanningNfc] = useState(false);
  const scanAbortRef = useRef<AbortController | null>(null);
  const gpsAbortRef = useRef<AbortController | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);

  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'ready' | 'error'>('idle');
  const [phoneFix, setPhoneFix] = useState<HighAccuracyFix | null>(null);
  const [showPinMap, setShowPinMap] = useState(false);

  const [lostPets, setLostPets] = useState<Pet[]>([]);
  const [loadingLost, setLoadingLost] = useState(true);
  const [speciesFilter, setSpeciesFilter] = useState<'all' | PetSpecies>('all');

  useEffect(() => {
    if (autoFocusCode) {
      const timer = window.setTimeout(() => {
        codeInputRef.current?.focus();
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [autoFocusCode]);

  useEffect(() => {
    let cancelled = false;
    async function loadLostPets() {
      setLoadingLost(true);
      try {
        const q = query(
          collection(db, 'pets'),
          where('status', '==', 'lost'),
          limit(24)
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          const items = snap.docs.map((d) => d.data() as Pet);
          setLostPets(items);
        }
      } catch (err) {
        if (!cancelled) {
          try {
            handleFirestoreError(err, OperationType.LIST, 'pets');
          } catch {
            // Keep UI usable even if connection temporarily fails
          }
        }
      } finally {
        if (!cancelled) setLoadingLost(false);
      }
    }
    void loadLostPets();
    return () => {
      cancelled = true;
      scanAbortRef.current?.abort();
      gpsAbortRef.current?.abort();
    };
  }, []);

  const handleCapturePhoneGps = async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      onNotify('Tu navegador no admite geolocalización del celular.', 'warning');
      return;
    }

    gpsAbortRef.current?.abort();
    const controller = new AbortController();
    gpsAbortRef.current = controller;

    setGpsStatus('locating');
    let latestFix: HighAccuracyFix | null = null;
    const res = await captureHighAccuracyPosition({
      targetAccuracyMeters: 10,
      minSamples: 3,
      targetSamples: 5,
      maxWaitMs: 14000,
      signal: controller.signal,
      onProgress: (partial) => {
        latestFix = partial;
        setPhoneFix(partial);
      },
    });

    if (controller.signal.aborted) return;

    if (res.ok) {
      setPhoneFix(res.fix);
      setGpsStatus('ready');
      onNotify(
        `Ubicación exacta del celular lista (±${res.fix.accuracy} m · ${res.fix.usedSamplesCount}/${res.fix.samplesCount} lecturas).`,
        'success'
      );
    } else {
      setGpsStatus(latestFix ? 'ready' : 'error');
      onNotify(
        res.reason === 'denied'
          ? 'Permití el acceso al GPS en tu navegador para compartir la ubicación exacta.'
          : 'No pudimos fijar el GPS todavía. Probá al aire libre o tocá el botón de nuevo.',
        'warning'
      );
    }
  };

  const handleSubmitCode = (e: FormEvent) => {
    e.preventDefault();
    const raw = codeInput.trim();
    const pathMatch = raw.match(/\/mascota\/([^/?#]+)/i);
    let candidate = raw;
    if (pathMatch && pathMatch[1]) {
      candidate = decodeURIComponent(pathMatch[1]);
    } else if (raw.includes('mascota=')) {
      try {
        const parsed = new URL(raw.startsWith('http') ? raw : `https://huellitas.app/${raw}`);
        const qCode = parsed.searchParams.get('mascota');
        if (qCode) candidate = qCode;
      } catch {
        // Fallback to raw input normalization
      }
    }
    const normalized = normalizePetCode(candidate);
    if (!isValidPetCodeFormat(normalized)) {
      setCodeError('Ingresá un código válido del collar (ej.: HL-0001-XXXX o DEMO-LUNA).');
      return;
    }
    setCodeError('');
    onOpenPetCode(normalized, entrySource === 'nfc' ? 'nfc' : 'web', phoneFix);
  };

  const handleToggleNfcScan = () => {
    if (scanningNfc) {
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      setScanningNfc(false);
      return;
    }

    if (!isWebNfcSupported()) {
      onNotify(
        'Tu navegador no permite lectura NFC directa. Acercá el collar con la pantalla desbloqueada o escribí el código.',
        'info'
      );
      return;
    }

    setScanningNfc(true);
    const controller = startNfcScan(
      (rawUrl) => {
        setScanningNfc(false);
        const match = rawUrl.match(/\/mascota\/([^/?#]+)/i);
        let extracted = '';
        if (match && match[1]) {
          extracted = normalizePetCode(match[1]);
        } else if (rawUrl.includes('mascota=')) {
          try {
            const parsed = new URL(rawUrl);
            extracted = normalizePetCode(parsed.searchParams.get('mascota') || '');
          } catch {
            extracted = '';
          }
        } else {
          const maybeCode = normalizePetCode(rawUrl);
          if (isValidPetCodeFormat(maybeCode)) {
            extracted = maybeCode;
          }
        }
        if (isValidPetCodeFormat(extracted)) {
          onNotify('Etiqueta HUELLITAS detectada.', 'success');
          onOpenPetCode(extracted, 'nfc', phoneFix);
        } else {
          onNotify('Collar NFC detectado. Ingresá el código impreso en el collar para abrir la ficha.', 'info');
          codeInputRef.current?.focus();
        }
      },
      (msg) => {
        setScanningNfc(false);
        onNotify(msg, 'warning');
      }
    );
    scanAbortRef.current = controller;
  };

  const filteredLost =
    speciesFilter === 'all'
      ? lostPets
      : lostPets.filter((p) => p.species === speciesFilter);

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-10 md:py-14 pb-24">
      {/* Intro Hero */}
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch mb-14"
      >
        <div className="lg:col-span-7 bg-[#EFEAE0] border border-[#E2DACB] rounded-[2rem] p-7 md:p-10 flex flex-col justify-center">
          <p className="text-xs font-medium text-[#5E8B76] mb-2">
            {entrySource === 'nfc'
              ? 'Collar NFC detectado · Ingresá el código del collar'
              : 'Ingreso «Te Encontré» · Sin necesidad de iniciar sesión'}
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#173F35] mb-3">
            {entrySource === 'nfc'
              ? 'Escribí el código impreso en el collar'
              : 'Gracias por detenerte a ayudar'}
          </h1>
          <p className="text-sm md:text-base text-[#55665E] leading-relaxed mb-7 max-w-xl">
            {entrySource === 'nfc'
              ? 'Ingresá el código alfanumérico grabado en la medalla para abrir al instante la ficha con todos los datos de la mascota, el contacto por WhatsApp y el mapa.'
              : 'Acercá tu teléfono al collar NFC, escaneá el código QR o ingresá el código impreso. Al abrir su ficha, HUELLITAS te pedirá permiso para compartir la ubicación del avistamiento.'}
          </p>

          <form onSubmit={handleSubmitCode} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#55665E] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={codeInputRef}
                  type="text"
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value.toUpperCase());
                    if (codeError) setCodeError('');
                  }}
                  placeholder="Ej.: HL-0001-XXXX"
                  aria-label="Código único de la mascota"
                  className="w-full h-12 pl-11 pr-4 rounded-2xl border border-[#D4CBB9] bg-white font-mono text-sm tracking-wide text-[#173F35] placeholder:text-[#55665E]/60 focus:outline-none focus:ring-2 focus:ring-[#173F35]/25 focus:border-[#173F35]"
                />
              </div>
              <button
                type="submit"
                className="h-12 px-6 rounded-2xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Ver ficha</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#55665E]">
              Al ingresar el código del collar se abre automáticamente la ficha completa de la mascota y el contacto privado por WhatsApp.
            </p>
            {codeError && (
              <p className="text-xs text-[#9A3412]">{codeError}</p>
            )}
          </form>

          {/* Optional Phone Exact GPS Calibration inside "Te Encontré" */}
          <div className="mt-5 rounded-2xl bg-[#FAF8F4] border border-[#E2DACB] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    gpsStatus === 'ready'
                      ? 'bg-[#E3ECE6] text-[#173F35]'
                      : 'bg-[#EFEAE0] text-[#5E8B76]'
                  }`}
                >
                  {gpsStatus === 'ready' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Crosshair className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#173F35]">
                    {gpsStatus === 'locating'
                      ? phoneFix
                        ? `Calibrando GPS (${phoneFix.samplesCount}/${phoneFix.targetSamples}) · ±${phoneFix.accuracy} m...`
                        : 'Obteniendo ubicación exacta del celular...'
                      : gpsStatus === 'ready' && phoneFix
                      ? `Ubicación lista (±${phoneFix.accuracy} m · ${getAccuracyLabel(phoneFix.accuracy)})`
                      : 'Ubicación exacta del celular (opcional)'}
                  </p>
                  <p className="text-[11px] text-[#55665E] leading-relaxed">
                    {gpsStatus === 'ready' && phoneFix
                      ? `${phoneFix.lat.toFixed(6)}, ${phoneFix.lng.toFixed(6)} · Se enviará solo al dueño al abrir la ficha.`
                      : 'Activala antes de ingresar el código para enviar con máxima exactitud dónde está la mascota.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={gpsStatus === 'locating'}
                onClick={() => void handleCapturePhoneGps()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E3ECE6] text-[#173F35] text-xs font-medium hover:bg-[#D5E3DA] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Crosshair className={`w-3.5 h-3.5 ${gpsStatus === 'locating' ? 'animate-spin' : ''}`} />
                <span>
                  {gpsStatus === 'locating'
                    ? 'Ubicando...'
                    : gpsStatus === 'ready'
                    ? 'Recalibrar GPS'
                    : 'Usar GPS del celular'}
                </span>
              </button>
            </div>

            {gpsStatus === 'error' && (
              <p className="text-[11px] text-[#9A3412]">
                No pudimos leer el GPS. Revisá los permisos de ubicación del navegador o probá abrir directamente la ficha.
              </p>
            )}

            {phoneFix && (
              <div className="pt-2 border-t border-[#EFEAE0] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#55665E]">
                    {phoneFix.usedSamplesCount}/{phoneFix.samplesCount} lecturas promediadas para mayor precisión
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPinMap((prev) => !prev)}
                    className="font-medium text-[#173F35] hover:text-[#5E8B76] underline underline-offset-2 cursor-pointer"
                  >
                    {showPinMap ? 'Ocultar mapa' : 'Ajustar punto exacto en el mapa'}
                  </button>
                </div>

                {showPinMap && (
                  <div className="space-y-1.5">
                    <HuellitasMap
                      center={{ lat: phoneFix.lat, lng: phoneFix.lng }}
                      zoom={17}
                      mode="picker"
                      onPickLocation={(coords) => {
                        setPhoneFix((prev) =>
                          prev
                            ? {
                                ...prev,
                                lat: Number(coords.lat.toFixed(6)),
                                lng: Number(coords.lng.toFixed(6)),
                                accuracy: Math.min(prev.accuracy, 5),
                                timestamp: Date.now(),
                              }
                            : prev
                        );
                        onNotify('Punto exacto ajustado manualmente en el mapa.', 'success');
                      }}
                      markers={[
                        {
                          id: 'finder-pin',
                          lat: phoneFix.lat,
                          lng: phoneFix.lng,
                          label: 'Lugar exacto donde está la mascota',
                          sublabel: `Precisión ±${phoneFix.accuracy} m`,
                          kind: 'sighting',
                          accuracyMeters: phoneFix.accuracy,
                          pulsing: true,
                        },
                      ]}
                      heightClass="h-48"
                    />
                    <p className="text-[11px] text-[#55665E]">
                      Tocá el mapa si querés mover el pin al lugar exacto donde la encontraste.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenPetCode(DEMO_PET_CODE, 'nfc', phoneFix)}
              className="inline-flex items-center gap-2 text-xs font-medium text-[#173F35] hover:text-[#5E8B76] underline underline-offset-4 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Probar simulación NFC interactiva (DEMO-LUNA)</span>
            </button>
          </div>
        </div>

        {/* Animated NFC Scanner Card */}
        <div className="lg:col-span-5 bg-[#173F35] text-[#FAF8F4] rounded-[2rem] p-8 flex flex-col items-center justify-center text-center relative overflow-hidden">
          <div className="relative w-32 h-32 flex items-center justify-center mb-5">
            {scanningNfc && (
              <>
                <motion.span
                  animate={{ scale: [1, 1.9], opacity: [0.55, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
                  className="absolute inset-0 rounded-full border border-[#D5E3DA]"
                />
                <motion.span
                  animate={{ scale: [1, 1.5], opacity: [0.65, 0] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut', delay: 0.45 }}
                  className="absolute inset-0 rounded-full border border-[#D5E3DA]"
                />
              </>
            )}
            <motion.button
              type="button"
              onClick={handleToggleNfcScan}
              whileTap={{ scale: 0.94 }}
              className="relative z-10 w-24 h-24 rounded-full bg-[#FAF8F4]/12 border border-[#FAF8F4]/25 flex items-center justify-center hover:bg-[#FAF8F4]/20 transition-colors cursor-pointer"
              aria-label={scanningNfc ? 'Detener lectura NFC' : 'Activar lector NFC'}
            >
              <SmartphoneNfc className="w-10 h-10 text-[#FAF8F4]" />
            </motion.button>
          </div>

          <h2 className="font-display text-2xl font-semibold mb-2">
            {scanningNfc ? 'Escuchando etiqueta NFC...' : 'Lector NFC directo'}
          </h2>
          <p className="text-xs text-[#D5E3DA] max-w-xs leading-relaxed mb-5">
            {scanningNfc
              ? 'Acercá la parte trasera de tu teléfono al collar HUELLITAS.'
              : 'Disponible en Android con Chrome. En iPhone o escritorio, acercá el collar al lector nativo o escribí el código.'}
          </p>
          <button
            type="button"
            onClick={handleToggleNfcScan}
            className="px-5 py-2.5 rounded-xl bg-[#FAF8F4] text-[#173F35] text-xs font-medium hover:bg-[#EFEAE0] transition-colors cursor-pointer"
          >
            {scanningNfc ? 'Cancelar escaneo' : 'Activar lector NFC'}
          </button>
        </div>
      </motion.div>

      {/* Active Lost Pets Board */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-medium text-[#5E8B76] mb-1">Alertas comunitarias activas</p>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#173F35]">
              Mascotas que buscan volver a casa
            </h2>
          </div>

          {/* Interactive Filter Controls */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFEAE0] border border-[#E2DACB] w-fit">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'perro', label: 'Perros' },
                { id: 'gato', label: 'Gatos' },
                { id: 'otro', label: 'Otras' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSpeciesFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  speciesFilter === tab.id
                    ? 'bg-white text-[#173F35] shadow-sm'
                    : 'text-[#55665E] hover:text-[#173F35]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loadingLost ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-3xl bg-[#EFEAE0]/70 border border-[#E2DACB] h-72 animate-pulse"
              />
            ))}
          </div>
        ) : filteredLost.length === 0 ? (
          <div className="rounded-3xl bg-white border border-[#E2DACB] p-10 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E3ECE6] text-[#173F35] flex items-center justify-center mb-4">
              <PawMark className="w-6 h-6" />
            </div>
            <h3 className="font-display text-xl font-semibold text-[#173F35] mb-2">
              No hay alertas activas en esta categoría
            </h3>
            <p className="text-sm text-[#55665E] max-w-md mx-auto mb-5">
              Cuando un propietario active el aviso de búsqueda en HUELLITAS, su ficha pública
              aparecerá aquí al instante.
            </p>
            <button
              type="button"
              onClick={() => onOpenPetCode(DEMO_PET_CODE, 'nfc')}
              className="px-5 py-2.5 rounded-xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] transition-colors cursor-pointer"
            >
              Ver ejemplo interactivo de ficha NFC
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredLost.map((pet, idx) => {
              const waPhone = sanitizePhoneForWhatsApp(pet.publicContactPhone);
              return (
                <motion.article
                  key={pet.petCode}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenPetCode(pet.petCode, 'web', phoneFix)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenPetCode(pet.petCode, 'web', phoneFix);
                    }
                  }}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: idx * 0.05, duration: 0.4 }}
                  whileHover={{ y: -4 }}
                  className="group text-left rounded-3xl overflow-hidden bg-white border border-[#E2DACB] hover:border-[#5E8B76] transition-colors flex flex-col cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFEAE0]">
                    <SafeImage
                      src={pet.photoUrl}
                      alt={`Fotografía de ${pet.name}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                      fallbackLabel={pet.name}
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#9A3412] font-medium mb-1">
                        Alerta activa · {SPECIES_LABELS[pet.species]}
                      </div>
                      <h3 className="font-display text-xl font-semibold text-[#173F35] mb-1">
                        {pet.name}
                      </h3>
                      <p className="text-xs text-[#55665E] mb-2">
                        {[pet.breed, pet.color, pet.age].filter(Boolean).join(' · ') || 'Sin detalles adicionales'}
                      </p>
                      {pet.traits && (
                        <p className="text-xs text-[#1E2B26]/85 line-clamp-2 leading-relaxed">
                          {pet.traits}
                        </p>
                      )}
                    </div>
                    <div className="pt-3 border-t border-[#EFEAE0] space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#55665E]">
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          <span className="truncate">{pet.approxAreaName || 'Zona aproximada'}</span>
                        </span>
                        <span className="font-mono text-[#173F35] shrink-0">{pet.petCode}</span>
                      </div>
                      {waPhone && (
                        <a
                          href={`https://wa.me/${waPhone}?text=${encodeURIComponent(
                            `Hola! Vi la alerta de ${pet.name} en HUELLITAS (${pet.petCode}).`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#173F35] text-[#FAF8F4] text-xs font-medium hover:bg-[#102E26] transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
