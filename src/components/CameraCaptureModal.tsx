import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  LocateFixed,
  MapPin,
  RotateCcw,
  SwitchCamera,
  X,
} from 'lucide-react';
import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import { compressCanvasToJpegDataUrl, compressImageToDataUrl } from '../lib/storage';

interface CameraCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
  title?: string;
  /** Optional subtle device location pill rendered on the camera viewfinder */
  locationStatus?: 'idle' | 'locating' | 'locked' | 'needs_manual' | 'manual';
  locationLabel?: string;
  onRequestLocation?: () => void;
}

export function CameraCaptureModal({
  open,
  onClose,
  onCapture,
  title = 'Sacar foto de la mascota',
  locationStatus,
  locationLabel,
  onRequestLocation,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef(0);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string>('');
  const [cameraReady, setCameraReady] = useState(false);
  const [capturedUrl, setCapturedUrl] = useState<string>('');
  const [processing, setProcessing] = useState(false);

  const stopStream = useCallback(() => {
    sessionRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      const mySession = sessionRef.current;
      setCameraError('');
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError(
          'Tu dispositivo no permite abrir la cámara desde el navegador. Podés elegir una foto desde tu galería.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        if (sessionRef.current !== mySession) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          if (sessionRef.current === mySession) {
            setCameraReady(true);
          }
        }
      } catch {
        if (sessionRef.current === mySession) {
          setCameraError(
            'No pudimos acceder a la cámara. Permití el uso o subí una foto con el botón de abajo.'
          );
        }
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      setCapturedUrl('');
      setCameraError('');
      return;
    }
    if (!capturedUrl) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [open, facingMode, capturedUrl, startCamera, stopStream]);

  const handleShutter = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    setProcessing(true);
    try {
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const canvas = document.createElement('canvas');
      canvas.width = vw;
      canvas.height = vh;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (facingMode === 'user') {
        ctx.translate(vw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, vw, vh);
      const dataUrl = await compressCanvasToJpegDataUrl(canvas, 680, 0.76);
      stopStream();
      setCapturedUrl(dataUrl);
    } finally {
      setProcessing(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 680, 0.76);
      stopStream();
      setCapturedUrl(dataUrl);
      setCameraError('');
    } catch {
      setCameraError('No pudimos leer esa imagen. Probá con otra foto JPG o PNG.');
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirm = () => {
    if (!capturedUrl) return;
    onCapture(capturedUrl);
    setCapturedUrl('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#26201D]/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="w-full max-w-md rounded-[2rem] bg-[#FFFBF6] border border-[#E8D9C8] overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-5 py-4 flex items-center justify-between border-b border-[#E8D9C8]">
              <div className="flex items-center gap-2 text-[#0E6E68]">
                <Camera className="w-4 h-4 text-[#D44A3A]" />
                <h3 className="font-display text-lg font-semibold">{title}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar cámara"
                className="p-2 rounded-xl text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#26201D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Viewfinder / Preview */}
            <div className="relative bg-[#1B1715] aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
              {capturedUrl ? (
                <img
                  src={capturedUrl}
                  alt="Vista previa de la foto capturada"
                  className="w-full h-full object-cover"
                />
              ) : cameraError ? (
                <div className="px-6 text-center text-[#FFFBF6] space-y-3">
                  <Camera className="w-10 h-10 mx-auto text-[#F46B5C]" />
                  <p className="text-xs leading-relaxed text-[#FFFBF6]/90">{cameraError}</p>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className={`w-full h-full object-cover ${
                      facingMode === 'user' ? 'scale-x-[-1]' : ''
                    }`}
                  />
                  {!cameraReady && (
                    <p className="absolute text-xs text-[#FFFBF6]/80">Iniciando cámara...</p>
                  )}
                </>
              )}

              {/* Compact Device Location Pill */}
              {locationStatus && (
                <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium backdrop-blur-md shadow-sm max-w-[78%] truncate ${
                      locationStatus === 'locked' || locationStatus === 'manual'
                        ? 'bg-[#0E6E68]/90 text-[#FFFBF6]'
                        : locationStatus === 'locating'
                        ? 'bg-black/65 text-[#FFFBF6]'
                        : 'bg-[#D97706]/90 text-[#FFFBF6]'
                    }`}
                  >
                    {locationStatus === 'locating' ? (
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    ) : (
                      <MapPin className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">
                      {locationLabel ||
                        (locationStatus === 'locating'
                          ? 'Ubicando dispositivo...'
                          : locationStatus === 'locked'
                          ? 'GPS fijado'
                          : locationStatus === 'manual'
                          ? 'Punto marcado'
                          : 'Sin GPS aún')}
                    </span>
                  </span>

                  {onRequestLocation && (
                    <button
                      type="button"
                      onClick={onRequestLocation}
                      disabled={locationStatus === 'locating'}
                      title="Actualizar ubicación del dispositivo"
                      aria-label="Actualizar ubicación del dispositivo"
                      className="pointer-events-auto w-7 h-7 rounded-full bg-white/95 text-[#0E6E68] shadow-sm flex items-center justify-center hover:bg-white disabled:opacity-65 cursor-pointer shrink-0"
                    >
                      {locationStatus === 'locating' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <LocateFixed className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Controls */}
            <div className="p-4 flex flex-col gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              {capturedUrl ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCapturedUrl('')}
                    className="h-11 rounded-2xl border border-[#E8D9C8] bg-white text-[#26201D] text-sm font-medium hover:bg-[#F8EFE4] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Volver a sacar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirm}
                    className="h-11 rounded-2xl huellitas-coral-btn text-[#FFFBF6] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Usar esta foto</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={processing}
                    className="inline-flex items-center gap-1.5 px-3.5 h-11 rounded-2xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] disabled:opacity-50 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>Galería</span>
                  </button>

                  <button
                    type="button"
                    disabled={!cameraReady || processing}
                    onClick={() => void handleShutter()}
                    aria-label="Tomar fotografía"
                    className="w-14 h-14 rounded-full huellitas-coral-btn text-[#FFFBF6] flex items-center justify-center border-4 border-[#FFF0EC] shadow-lg disabled:opacity-45 transition-transform active:scale-95 cursor-pointer"
                  >
                    <Camera className="w-6 h-6" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                    }
                    disabled={Boolean(cameraError)}
                    title="Cambiar cámara"
                    aria-label="Cambiar cámara"
                    className="inline-flex items-center gap-1.5 px-3.5 h-11 rounded-2xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] disabled:opacity-40 cursor-pointer"
                  >
                    <SwitchCamera className="w-4 h-4" />
                    <span className="hidden sm:inline">Girar</span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
