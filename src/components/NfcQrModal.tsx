import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Printer,
  SmartphoneNfc,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { isWebNfcSupported, writeUrlToNfcTag } from '../lib/nfc';
import { getNfcCollarUrl, getPublicPetUrl } from '../lib/utils';
import { Pet } from '../types';
import { PawMark } from './PawMark';

interface NfcQrModalProps {
  pet: Pet | null;
  onClose: () => void;
  onNfcWritten: (petCode: string) => Promise<void>;
  onSimulateScan: (petCode: string, source?: 'nfc' | 'qr') => void;
  onSimulateNfcEntry: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function NfcQrModal({
  pet,
  onClose,
  onNfcWritten,
  onSimulateScan,
  onSimulateNfcEntry,
  onNotify,
}: NfcQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedQrUrl, setCopiedQrUrl] = useState(false);
  const [copiedNfcUrl, setCopiedNfcUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [writingNfc, setWritingNfc] = useState(false);

  const qrPetUrl = pet ? getPublicPetUrl(pet.petCode) : '';
  const nfcCollarUrl = getNfcCollarUrl();

  useEffect(() => {
    if (!pet) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    setQrDataUrl('');
    QRCode.toDataURL(qrPetUrl, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0E6E68',
        light: '#FFFBF6',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [pet, qrPetUrl]);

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

  const handleCopyNfcUrl = async () => {
    try {
      await navigator.clipboard.writeText(nfcCollarUrl);
      setCopiedNfcUrl(true);
      onNotify('Enlace NFC de ingreso de código copiado.', 'success');
      window.setTimeout(() => setCopiedNfcUrl(false), 2000);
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

  const handleDownloadQr = () => {
    if (!qrDataUrl || !pet) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `HUELLITAS-QR-${pet.petCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify(`Código QR directo de ${pet.name} descargado.`, 'success');
  };

  const handleWriteNfc = async () => {
    if (!pet) return;
    setWritingNfc(true);
    const result = await writeUrlToNfcTag(nfcCollarUrl);
    setWritingNfc(false);
    if (result.ok) {
      await onNfcWritten(pet.petCode);
      onNotify(result.message, 'success');
    } else {
      onNotify(result.message, 'info');
    }
  };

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
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 md:p-8 shadow-2xl"
          >
            <div className="no-print flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-medium text-[#14857C] mb-1">
                  HUELLITAS · Collar inteligente NFC y QR
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#0E6E68]">
                  Identificación de {pet.name}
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
                {/* Printable Collar QR Card */}
              <div className="md:col-span-5 bg-white border border-[#E8D9C8] rounded-3xl p-5 text-center">
                <div className="inline-flex items-center gap-1.5 text-[#0E6E68] mb-3">
                  <PawMark className="w-4 h-4" />
                  <span className="font-display text-sm font-semibold">HUELLITAS</span>
                </div>
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Código QR directo a la ficha de ${pet.name}`}
                    className="w-44 h-44 mx-auto rounded-xl border border-[#F8EFE4] mb-3"
                  />
                ) : (
                  <div className="w-44 h-44 mx-auto rounded-xl bg-[#F8EFE4] animate-pulse mb-3" />
                )}
                <p className="font-display text-lg font-semibold text-[#0E6E68]">{pet.name}</p>
                <p className="font-mono text-xs text-[#63564E] mb-1">{pet.petCode}</p>
                <p className="text-[11px] text-[#14857C] mb-4">
                  Al escanear este QR se abre directo la ficha de {pet.name}.
                </p>
                <div className="no-print flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar QR (PNG)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-[#E8D9C8] text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir tarjeta</span>
                  </button>
                </div>
              </div>

              {/* NFC Controls & Instructions */}
              <div className="no-print md:col-span-7 space-y-4">
                {/* Prominent Generated Collar Code */}
                <div className="rounded-2xl bg-[#E0F4F1] border border-[#9FD5CC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[#14857C]">
                      Código único para grabar en el collar
                    </p>
                    <p className="font-mono text-2xl font-bold tracking-wider text-[#0E6E68]">
                      {pet.petCode}
                    </p>
                    <p className="text-[11px] text-[#63564E] mt-1">
                      Al ingresarlo en «Te Encontré» se abre la ficha completa de {pet.name} y tu contacto por WhatsApp.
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

                {/* Write NFC Tag (opens code-entry page) */}
                <div className="rounded-2xl bg-[#0E6E68] text-[#FFFBF6] p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg font-semibold">
                        Grabación NFC del collar
                      </h3>
                      <p className="text-xs text-[#BCE6DF]">
                        Al apoyar el celular lleva a «Te Encontré» para ingresar el código del collar ({pet.petCode}).
                      </p>
                      <p className="text-[11px] text-[#BCE6DF]/80 mt-1">
                        Grabaciones registradas: <span className="font-mono tabular-nums">{pet.nfcWritesCount}</span>
                      </p>
                    </div>
                    <div className="relative shrink-0">
                      {writingNfc && (
                        <motion.span
                          animate={{ scale: [1, 1.8], opacity: [0.6, 0] }}
                          transition={{ duration: 1.2, repeat: Infinity }}
                          className="absolute inset-0 rounded-full border border-[#BCE6DF]"
                        />
                      )}
                      <div className="w-10 h-10 rounded-full bg-[#FFFBF6]/15 flex items-center justify-center">
                        <SmartphoneNfc className="w-5 h-5" />
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={nfcCollarUrl}
                      aria-label="Enlace para grabar en la etiqueta NFC"
                      className="flex-1 h-9 px-3 rounded-xl border border-[#FFFBF6]/20 bg-[#FFFBF6]/10 font-mono text-[10px] text-[#FFFBF6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyNfcUrl()}
                      className="h-9 px-3 rounded-xl bg-[#FFFBF6]/15 text-[#FFFBF6] hover:bg-[#FFFBF6]/25 transition-colors inline-flex items-center gap-1 text-[11px] font-medium shrink-0 cursor-pointer"
                    >
                      {copiedNfcUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedNfcUrl ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleWriteNfc()}
                    disabled={writingNfc}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#FFFBF6] text-[#0E6E68] text-xs font-semibold hover:bg-[#F8EFE4] disabled:opacity-70 transition-colors cursor-pointer"
                  >
                    {writingNfc
                      ? 'Acercá la etiqueta NFC ahora...'
                      : isWebNfcSupported()
                      ? 'Grabar enlace en etiqueta NFC ahora'
                      : 'Grabar NFC (instrucciones / Android Chrome)'}
                  </button>
                </div>

                {/* Instructions */}
                <div className="rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] p-4 space-y-2 text-xs text-[#26201D] leading-relaxed">
                  <p className="font-semibold text-[#0E6E68]">
                    Cómo funcionan el QR y el NFC en HUELLITAS
                  </p>
                  <p>1. <strong>QR:</strong> al escanearlo abre directo la ficha de {pet.name} con foto, datos y WhatsApp.</p>
                  <p>2. <strong>NFC:</strong> grabá el enlace NFC en una medalla NTAG213/215/216 (directo en Chrome Android o con NFC Tools en iPhone/PC). Al acercar el celular abre «Te Encontré» para escribir el código del collar.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSimulateScan(pet.petCode, 'qr');
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#0E6E68] text-[#0E6E68] text-xs font-medium hover:bg-[#E0F4F1] transition-colors cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Probar QR (ver ficha directo)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSimulateNfcEntry();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] transition-colors cursor-pointer"
                  >
                    <SmartphoneNfc className="w-3.5 h-3.5" />
                    <span>Probar NFC (ingresar código)</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
