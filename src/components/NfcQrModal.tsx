import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Printer,
  QrCode,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getOfficialCodeSerial, TOTAL_OFFICIAL_CODES } from '../lib/codes';
import {
  generateCollarBackStickerDataUrl,
  generateOfficialQrDataUrl,
} from '../lib/qrCollar';
import { getPublicPetUrl } from '../lib/utils';
import { CollarCode, Pet } from '../types';
import { PawMark } from './PawMark';

interface NfcQrModalProps {
  pet: Pet | null;
  currentUserUid: string | null;
  emailVerified: boolean;
  collarCodeRecord?: CollarCode | null;
  collarCodesLoaded?: boolean;
  onClose: () => void;
  onActivateQr: (pet: Pet) => Promise<void>;
  onSimulateScan: (petCode: string, source?: 'qr') => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function NfcQrModal({
  pet,
  currentUserUid,
  emailVerified,
  collarCodeRecord,
  collarCodesLoaded = true,
  onClose,
  onActivateQr,
  onSimulateScan,
  onNotify,
}: NfcQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [stickerDataUrl, setStickerDataUrl] = useState('');
  const [previewMode, setPreviewMode] = useState<'sticker' | 'qr'>('sticker');
  const [copiedQrUrl, setCopiedQrUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [activatingQr, setActivatingQr] = useState(false);

  const qrPetUrl = pet ? getPublicPetUrl(pet.petCode) : '';

  const isAuthorizedOwner = Boolean(
    pet && currentUserUid && currentUserUid === pet.ownerId && emailVerified
  );
  const isQrActive = Boolean(collarCodeRecord?.qrActivated);
  const serial = pet
    ? collarCodeRecord?.serial && collarCodeRecord.serial > 0
      ? collarCodeRecord.serial
      : getOfficialCodeSerial(pet.petCode)
    : 0;

  useEffect(() => {
    if (!pet) {
      setQrDataUrl('');
      setStickerDataUrl('');
      return;
    }
    let active = true;
    setQrDataUrl('');
    setStickerDataUrl('');
    setPreviewMode('sticker');

    (async () => {
      try {
        const cleanQr = await generateOfficialQrDataUrl(pet.petCode, 1024);
        if (!active) return;
        setQrDataUrl(cleanQr);
        const sticker = await generateCollarBackStickerDataUrl({
          petCode: pet.petCode,
          petName: pet.name,
          serial,
          qrDataUrl: cleanQr,
        });
        if (active) setStickerDataUrl(sticker);
      } catch {
        if (active) {
          setQrDataUrl('');
          setStickerDataUrl('');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [pet, serial]);

  const handleActivate = async () => {
    if (!pet || !isAuthorizedOwner) return;
    setActivatingQr(true);
    try {
      await onActivateQr(pet);
    } finally {
      setActivatingQr(false);
    }
  };

  const handleCopyQrUrl = async () => {
    try {
      await navigator.clipboard.writeText(qrPetUrl);
      setCopiedQrUrl(true);
      onNotify('Enlace directo del QR copiado al portapapeles.', 'success');
      window.setTimeout(() => setCopiedQrUrl(false), 2000);
    } catch {
      onNotify('No se pudo copiar automáticamente. Seleccionalo manualmente.', 'info');
    }
  };

  const handleCopyCode = async () => {
    if (!pet) return;
    try {
      await navigator.clipboard.writeText(pet.petCode);
      setCopiedCode(true);
      onNotify(`Código del collar ${pet.petCode} copiado.`, 'success');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      onNotify(`Código del collar: ${pet.petCode}`, 'info');
    }
  };

  const ensureOwnerCanDownload = (): boolean => {
    if (!pet || !isAuthorizedOwner) {
      onNotify(
        'Solo el propietario autenticado («Soy Dueño») puede descargar el QR del collar.',
        'warning'
      );
      return false;
    }
    if (!isQrActive) {
      onNotify('Activá primero el QR oficial antes de descargarlo.', 'info');
      return false;
    }
    return true;
  };

  const handleDownloadSticker = () => {
    if (!ensureOwnerCanDownload() || !stickerDataUrl || !pet) return;
    const link = document.createElement('a');
    link.href = stickerDataUrl;
    link.download = `HUELLITAS-STICKER-COLLAR-${pet.petCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify(
      `Sticker QR gratuito de ${pet.name} descargado. Imprimilo, recortalo y ponelo en tu propio collar.`,
      'success'
    );
  };

  const handleDownloadQr = () => {
    if (!ensureOwnerCanDownload() || !qrDataUrl || !pet) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `HUELLITAS-QR-${pet.petCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify(`Código QR gratuito de ${pet.name} descargado.`, 'success');
  };

  const activePreviewSrc = previewMode === 'sticker' ? stickerDataUrl || qrDataUrl : qrDataUrl;

  return (
    <AnimatePresence>
      {pet && (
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
            <div className="no-print flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-medium text-[#14857C] mb-1">
                  HUELLITAS · Código QR oficial gratuito
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#0E6E68]">
                  QR para el collar de {pet.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana"
                className="p-2 rounded-full text-[#63564E] hover:bg-[#F8EFE4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Printable Collar Back Sticker & QR Card (Owner-only download) */}
              <div className="md:col-span-5 bg-white border border-[#E8D9C8] rounded-3xl p-5 text-center space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-[#0E6E68]">
                    <PawMark className="w-4 h-4" />
                    <span className="font-display text-sm font-semibold">HUELLITAS</span>
                  </div>
                  {!collarCodesLoaded && !isQrActive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F8EFE4] text-[#63564E] text-[10px] font-medium">
                      <span>Verificando...</span>
                    </span>
                  ) : isQrActive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#E0F4F1] text-[#0E6E68] text-[10px] font-semibold">
                      <CheckCircle2 className="w-3 h-3 text-[#14857C]" />
                      <span>QR gratis activo</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF0EC] text-[#B33628] text-[10px] font-semibold">
                      <span>Pendiente</span>
                    </span>
                  )}
                </div>

                {/* Format Switcher */}
                <div className="no-print grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F8EFE4] border border-[#E8D9C8]">
                  <button
                    type="button"
                    onClick={() => setPreviewMode('sticker')}
                    className={`py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      previewMode === 'sticker'
                        ? 'bg-white text-[#0E6E68] shadow-xs'
                        : 'text-[#63564E] hover:text-[#0E6E68]'
                    }`}
                  >
                    Sticker collar
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMode('qr')}
                    className={`py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      previewMode === 'qr'
                        ? 'bg-white text-[#0E6E68] shadow-xs'
                        : 'text-[#63564E] hover:text-[#0E6E68]'
                    }`}
                  >
                    Solo QR
                  </button>
                </div>

                {/* Preview Image */}
                {activePreviewSrc ? (
                  <div className="relative">
                    <img
                      src={activePreviewSrc}
                      alt={`QR oficial de ${pet.name} para tu propio collar`}
                      className={`w-52 h-52 mx-auto rounded-2xl border border-[#F8EFE4] transition-opacity ${
                        isQrActive || !collarCodesLoaded ? 'opacity-100' : 'opacity-40 grayscale'
                      }`}
                    />
                    {collarCodesLoaded && !isQrActive && (
                      <div className="absolute inset-0 flex items-center justify-center p-4">
                        <span className="px-3 py-1.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-[11px] font-semibold shadow-md">
                          Activá el QR para descargarlo
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="w-52 h-52 mx-auto rounded-2xl bg-[#F8EFE4] animate-pulse" />
                )}

                <div>
                  <p className="font-display text-lg font-semibold text-[#0E6E68] leading-tight">
                    {pet.name}
                  </p>
                  <p className="font-mono text-xs text-[#63564E]">{pet.petCode}</p>
                  {serial > 0 && (
                    <p className="text-[11px] font-medium text-[#14857C] mt-0.5 tabular-nums">
                      Serie oficial #{String(serial).padStart(4, '0')} /{' '}
                      {TOTAL_OFFICIAL_CODES.toLocaleString('es-AR')}
                    </p>
                  )}
                </div>

                <p className="text-[11px] text-[#63564E] leading-snug">
                  {previewMode === 'sticker'
                    ? '100% gratis · Listo para imprimir, recortar y pegar en tu propio collar o chapita.'
                    : `QR de alta precisión (nivel H) que abre directo la ficha de ${pet.name}.`}
                </p>

                {/* Owner-only activation & download controls */}
                <div className="no-print flex flex-col gap-2 pt-1">
                  {!isAuthorizedOwner ? (
                    <div className="rounded-xl bg-[#FFF0EC] border border-[#F4B8AE] p-3 text-[11px] text-[#8F2C20] flex items-center justify-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>Solo el dueño verificado puede bajar este QR.</span>
                    </div>
                  ) : !collarCodesLoaded && !isQrActive ? (
                    <div className="rounded-xl bg-[#F8EFE4] border border-[#E8D9C8] p-3 text-[11px] text-[#63564E]">
                      Verificando activación del QR oficial...
                    </div>
                  ) : !isQrActive ? (
                    <button
                      type="button"
                      disabled={activatingQr}
                      onClick={() => void handleActivate()}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl huellitas-coral-btn text-[#FFFBF6] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {activatingQr
                          ? 'Activando QR oficial...'
                          : 'Activar QR gratuito ahora'}
                      </span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!stickerDataUrl}
                        onClick={handleDownloadSticker}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl huellitas-coral-btn text-[#FFFBF6] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar sticker para collar (PNG)</span>
                      </button>
                      <button
                        type="button"
                        disabled={!qrDataUrl}
                        onClick={handleDownloadQr}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] disabled:opacity-50 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Descargar solo QR (PNG)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-[#E8D9C8] text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>Imprimir tarjeta</span>
                      </button>
                    </>
                  )}
                  <p className="text-[10px] text-[#63564E] flex items-center justify-center gap-1 pt-0.5">
                    <ShieldCheck className="w-3 h-3 text-[#14857C]" />
                    <span>Descarga gratuita exclusiva del rol «Soy Dueño»</span>
                  </p>
                </div>
              </div>

              {/* QR Instructions & Direct Links */}
              <div className="no-print md:col-span-7 space-y-4">
                {/* Free Banner */}
                <div className="rounded-2xl bg-[#0E6E68] text-[#FFFBF6] p-5 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-[#FFFBF6]/15 flex items-center justify-center shrink-0">
                    <QrCode className="w-5 h-5 text-[#F2C14E]" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold leading-snug">
                      100% gratis · Usalo en tu propio collar
                    </h3>
                    <p className="text-xs text-[#BCE6DF] leading-relaxed mt-1">
                      Al cargar la ficha de {pet.name} ya tenés tu código QR oficial listo para
                      bajar, imprimir y adherir en la chapita o collar que elijas, sin costos ni
                      chips especiales.
                    </p>
                  </div>
                </div>

                {/* Prominent Generated Collar Code */}
                <div className="rounded-2xl bg-[#E0F4F1] border border-[#9FD5CC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[#14857C]">
                      {serial > 0
                        ? `Código oficial #${String(serial).padStart(4, '0')} de ${TOTAL_OFFICIAL_CODES.toLocaleString('es-AR')} para tu collar`
                        : 'Código único para imprimir en tu collar'}
                    </p>
                    <p className="font-mono text-2xl font-bold tracking-wider text-[#0E6E68]">
                      {pet.petCode}
                    </p>
                    <p className="text-[11px] text-[#63564E] mt-1">
                      Quien lo escanee o lo ingrese en «Te Encontré» abrirá la ficha de {pet.name},
                      su chat privado con cámara y tu contacto por WhatsApp.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="h-10 px-4 rounded-xl bg-[#0E6E68] text-[#FFFBF6] hover:bg-[#0A5652] transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copiado' : 'Copiar código'}</span>
                  </button>
                </div>

                {/* Direct QR URL */}
                <div>
                  <label className="block text-xs font-semibold text-[#0E6E68] mb-1.5">
                    Enlace del QR (abre directo la ficha de {pet.name})
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={qrPetUrl}
                      className="flex-1 h-10 px-3 rounded-xl border border-[#DCC7B0] bg-white font-mono text-[11px] text-[#0E6E68] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyQrUrl()}
                      className="h-10 px-3.5 rounded-xl bg-[#F8EFE4] text-[#0E6E68] hover:bg-[#E8D9C8] transition-colors inline-flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      {copiedQrUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedQrUrl ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                {/* Instructions */}
                <div className="rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] p-4 space-y-2 text-xs text-[#26201D] leading-relaxed">
                  <p className="font-semibold text-[#0E6E68]">
                    Cómo poner el QR en tu propio collar
                  </p>
                  <p>
                    1. Descargá el <strong>sticker circular (PNG)</strong> o el{' '}
                    <strong>solo QR (PNG)</strong> e imprimilo sobre papel autoadhesivo, vinilo o
                    plastificalo para que resista la lluvia.
                  </p>
                  <p>
                    2. Recortalo por la línea punteada y pegalo en la{' '}
                    <strong>chapita o collar propio</strong> de {pet.name} (sirve para perros,
                    gatos y cualquier mascota).
                  </p>
                  <p>
                    3. Quien apunte la cámara de su celular abrirá directo la ficha de {pet.name}{' '}
                    con tu WhatsApp, chat privado con cámara y GPS.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSimulateScan(pet.petCode, 'qr');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#0E6E68] text-[#0E6E68] text-xs font-semibold hover:bg-[#E0F4F1] transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Probar QR (ver ficha directo)</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
