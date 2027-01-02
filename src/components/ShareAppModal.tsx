import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Download,
  MessageCircle,
  QrCode,
  Share2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { getAppBaseUrl } from '../lib/utils';

interface ShareAppModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (message: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function ShareAppModal({ open, onClose, onNotify }: ShareAppModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const shareUrl = getAppBaseUrl();
  const shareText =
    'Conocé HUELLITAS: cada huella merece volver a casa. Identificación de mascotas con código QR gratuito y GPS.';
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;
  const appLogoSrc = `${import.meta.env.BASE_URL || '/'}pwa-192x192.png`;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setQrDataUrl('');
    setCopied(false);

    QRCode.toDataURL(shareUrl, {
      width: 560,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0E6E68',
        light: '#FFFBF6',
      },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });

    return () => {
      active = false;
    };
  }, [open, shareUrl]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify('Enlace de HUELLITAS copiado para compartir.', 'success');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify('Copiá el enlace manualmente desde el campo.', 'warning');
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'HUELLITAS — Cada huella merece volver a casa',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    await handleCopyLink();
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'HUELLITAS-compartir-QR.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify('Código QR descargado en PNG.', 'success');
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="share-app-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#0A5652]/45 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.22 }}
            className="relative z-10 w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#FFFBF6] border border-[#E8D9C8] rounded-3xl p-6 sm:p-7 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="flex items-center gap-3">
                <img
                  src={appLogoSrc}
                  alt="Logo de HUELLITAS"
                  className="w-12 h-12 rounded-2xl border border-[#E8D9C8] bg-white object-cover shrink-0 shadow-xs"
                />
                <div>
                  <h2
                    id="share-app-title"
                    className="font-display text-2xl font-semibold text-[#0E6E68] leading-tight"
                  >
                    Compartir HUELLITAS
                  </h2>
                  <p className="text-xs text-[#63564E] mt-0.5">
                    Mostrá el código QR o compartí el enlace directo
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana para compartir"
                className="p-2 rounded-xl text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#0E6E68] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] p-5 text-center mb-5">
              <div className="inline-flex items-center justify-center p-3 rounded-2xl bg-[#FFFBF6] border border-[#E8D9C8] shadow-xs mb-3">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Código QR para abrir la página de HUELLITAS"
                    className="w-48 h-48 sm:w-52 sm:h-52 object-contain"
                  />
                ) : (
                  <div className="w-48 h-48 sm:w-52 sm:h-52 flex flex-col items-center justify-center gap-2 text-[#63564E]">
                    <QrCode className="w-8 h-8 animate-pulse text-[#14857C]" />
                    <span className="text-xs">Generando código QR…</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-[#63564E] max-w-xs mx-auto leading-relaxed">
                Escaneá este QR con la cámara del celular para entrar directamente a HUELLITAS.
              </p>
            </div>

            <div className="mb-4">
              <label
                htmlFor="huellitas-share-url"
                className="block text-[11px] font-medium text-[#63564E] mb-1.5"
              >
                Enlace de la página
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="huellitas-share-url"
                  type="text"
                  readOnly
                  value={shareUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-[#E8D9C8] font-mono text-xs text-[#26201D] focus:outline-none focus:border-[#0E6E68]"
                />
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#E0F4F1] text-[#0E6E68] text-xs font-medium hover:bg-[#BCE6DF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-2.5">
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>Compartir enlace</span>
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#206A4D] text-white text-sm font-medium hover:bg-[#18523B] transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Enviar por WhatsApp</span>
              </a>
            </div>

            <button
              type="button"
              onClick={handleDownloadQr}
              disabled={!qrDataUrl}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar código QR (PNG)</span>
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
