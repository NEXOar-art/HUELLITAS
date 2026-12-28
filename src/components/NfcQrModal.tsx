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
import { getPublicPetUrl } from '../lib/utils';
import { Pet } from '../types';
import { PawMark } from './PawMark';

interface NfcQrModalProps {
  pet: Pet | null;
  onClose: () => void;
  onNfcWritten: (petCode: string) => Promise<void>;
  onSimulateScan: (petCode: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function NfcQrModal({
  pet,
  onClose,
  onNfcWritten,
  onSimulateScan,
  onNotify,
}: NfcQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [writingNfc, setWritingNfc] = useState(false);

  const publicUrl = pet ? getPublicPetUrl(pet.petCode) : '';

  useEffect(() => {
    if (!pet) return;
    let active = true;
    QRCode.toDataURL(publicUrl, {
      width: 520,
      margin: 2,
      color: {
        dark: '#173F35',
        light: '#FAF8F4',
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
  }, [pet, publicUrl]);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      onNotify('Enlace público copiado al portapapeles.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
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
    link.download = `HUELLITAS-${pet.petCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify(`Código QR de ${pet.name} descargado.`, 'success');
  };

  const handleWriteNfc = async () => {
    if (!pet) return;
    setWritingNfc(true);
    const result = await writeUrlToNfcTag(publicUrl);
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
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-[#173F35]/45 backdrop-blur-xs md:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl bg-[#FAF8F4] border border-[#E2DACB] p-6 md:p-8 shadow-2xl"
          >
            <div className="no-print flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="text-xs font-medium text-[#5E8B76] mb-1">
                  HUELLITAS · Collar inteligente NFC y QR
                </p>
                <h2 className="font-display text-2xl font-semibold text-[#173F35]">
                  Identificación de {pet.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana"
                className="p-2 rounded-full text-[#55665E] hover:bg-[#EFEAE0] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Printable Collar QR Card */}
              <div className="md:col-span-5 bg-white border border-[#E2DACB] rounded-3xl p-5 text-center">
                <div className="inline-flex items-center gap-1.5 text-[#173F35] mb-3">
                  <PawMark className="w-4 h-4" />
                  <span className="font-display text-sm font-semibold">HUELLITAS</span>
                </div>
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Código QR de ${pet.name}`}
                    className="w-44 h-44 mx-auto rounded-xl border border-[#EFEAE0] mb-3"
                  />
                ) : (
                  <div className="w-44 h-44 mx-auto rounded-xl bg-[#EFEAE0] animate-pulse mb-3" />
                )}
                <p className="font-display text-lg font-semibold text-[#173F35]">{pet.name}</p>
                <p className="font-mono text-xs text-[#55665E] mb-4">{pet.petCode}</p>
                <div className="no-print flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#173F35] text-[#FAF8F4] text-xs font-medium hover:bg-[#102E26] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar QR (PNG)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-[#E2DACB] text-[#173F35] text-xs font-medium hover:bg-[#EFEAE0] cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir tarjeta</span>
                  </button>
                </div>
              </div>

              {/* NFC Controls & Instructions */}
              <div className="no-print md:col-span-7 space-y-4">
                {/* Prominent Generated Collar Code */}
                <div className="rounded-2xl bg-[#E3ECE6] border border-[#C9D6CE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-[#5E8B76]">
                      Código único para grabar en el collar
                    </p>
                    <p className="font-mono text-2xl font-bold tracking-wider text-[#173F35]">
                      {pet.petCode}
                    </p>
                    <p className="text-[11px] text-[#55665E] mt-1">
                      Al ingresarlo en «Te Encontré» se muestran los datos de {pet.name} y tu contacto al instante.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="h-10 px-4 rounded-xl bg-[#173F35] text-[#FAF8F4] hover:bg-[#102E26] transition-colors inline-flex items-center justify-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copiado' : 'Copiar código'}</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#173F35] mb-1.5">
                    URL pública vinculada
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={publicUrl}
                      className="flex-1 h-10 px-3 rounded-xl border border-[#D4CBB9] bg-white font-mono text-[11px] text-[#173F35] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      className="h-10 px-3.5 rounded-xl bg-[#EFEAE0] text-[#173F35] hover:bg-[#E2DACB] transition-colors inline-flex items-center gap-1.5 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                {/* Write NFC Tag */}
                <div className="rounded-2xl bg-[#173F35] text-[#FAF8F4] p-5">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <h3 className="font-display text-lg font-semibold">
                        Grabación NFC
                      </h3>
                      <p className="text-xs text-[#D5E3DA]">
                        Grabaciones registradas: <span className="font-mono tabular-nums">{pet.nfcWritesCount}</span>
                      </p>
                    </div>
                    <div className="relative">
                      {writingNfc && (
                        <motion.span
                          animate={{ scale: [1, 1.8], opacity: [0.6, 0] }}
                          transition={{ duration: 1.2, repeat: Infinity }}
                          className="absolute inset-0 rounded-full border border-[#D5E3DA]"
                        />
                      )}
                      <div className="w-10 h-10 rounded-full bg-[#FAF8F4]/15 flex items-center justify-center">
                        <SmartphoneNfc className="w-5 h-5" />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleWriteNfc()}
                    disabled={writingNfc}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#FAF8F4] text-[#173F35] text-xs font-semibold hover:bg-[#EFEAE0] disabled:opacity-70 transition-colors cursor-pointer"
                  >
                    {writingNfc
                      ? 'Acercá la etiqueta NFC ahora...'
                      : isWebNfcSupported()
                      ? 'Grabar en etiqueta NFC ahora'
                      : 'Grabar NFC (instrucciones / Android Chrome)'}
                  </button>
                </div>

                {/* Instructions */}
                <div className="rounded-2xl bg-[#EFEAE0]/70 border border-[#E2DACB] p-4 space-y-2 text-xs text-[#1E2B26] leading-relaxed">
                  <p className="font-semibold text-[#173F35]">
                    Instrucciones de grabación NFC de HUELLITAS
                  </p>
                  <p>1. Conseguí una medalla o sticker compatible (NTAG213, NTAG215 o NTAG216).</p>
                  <p>2. En Android con Chrome, tocá «Grabar en etiqueta NFC ahora» y acercá la medalla.</p>
                  <p>3. En iPhone o PC, copiá la URL pública de arriba y grabala como registro «URL / URI» usando NFC Tools.</p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSimulateScan(pet.petCode);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#173F35] text-[#173F35] text-xs font-medium hover:bg-[#E3ECE6] transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir y simular escaneo público de {pet.name}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
