import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Megaphone, MessageCircle, Send, Store, X } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString } from '../lib/utils';
import { FIELD_LIMITS } from '../types';

interface PublicidadModalProps {
  open: boolean;
  currentUserUid?: string;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

function createInquiryId(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random()
          .toString(36)
          .slice(2, 10)}`;
  return `ad_${randomPart}`.slice(0, 64);
}

export function PublicidadModal({
  open,
  currentUserUid = '',
  onClose,
  onNotify,
}: PublicidadModalProps) {
  const [businessName, setBusinessName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [idea, setIdea] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSubmitted(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleCloseAndReset = () => {
    if (submitted) {
      setBusinessName('');
      setWhatsapp('');
      setIdea('');
      setSubmitted(false);
    }
    setError('');
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanBusiness = clampString(businessName, FIELD_LIMITS.adBusinessName);
    const cleanWhatsapp = clampString(whatsapp, FIELD_LIMITS.adWhatsapp);
    const cleanIdea = clampString(idea, FIELD_LIMITS.adIdea);

    if (cleanBusiness.length < 1) {
      setError('Escribí el nombre de tu local o emprendimiento.');
      return;
    }
    if (cleanWhatsapp.length < 6) {
      setError('Ingresá un número de WhatsApp válido (mínimo 6 caracteres).');
      return;
    }
    if (cleanIdea.length < 10) {
      setError('Contanos un poquito más sobre tu idea para publicitar (mínimo 10 caracteres).');
      return;
    }

    setError('');
    setSubmitting(true);
    const inquiryId = createInquiryId();

    try {
      await setDoc(doc(db, 'adInquiries', inquiryId), {
        id: inquiryId,
        businessName: cleanBusiness,
        whatsapp: cleanWhatsapp,
        idea: cleanIdea,
        status: 'new',
        reporterUid: currentUserUid || '',
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      onNotify(
        `¡Gracias, ${cleanBusiness}! Recibimos tu propuesta de publicidad.`,
        'success'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `adInquiries/${inquiryId}`);
      } catch {
        setError(
          'No pudimos enviar tu consulta en este momento. Revisá tu conexión e intentá nuevamente.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A5652]/50 backdrop-blur-xs sm:p-4"
          onClick={handleCloseAndReset}
          role="dialog"
          aria-modal="true"
          aria-labelledby="publicidad-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 32, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 sm:p-7 shadow-2xl relative"
          >
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[#FFF0EC] border border-[#F4B8AE] text-[#D44A3A] flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-[#D44A3A]">
                    HUELLITAS · Publicidad solidaria
                  </p>
                  <h2
                    id="publicidad-modal-title"
                    className="font-display text-2xl font-semibold text-[#0E6E68] leading-tight"
                  >
                    Publicitá tu local
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseAndReset}
                aria-label="Cerrar formulario de publicidad"
                className="p-2 rounded-full text-[#63564E] hover:bg-[#F8EFE4] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {submitted ? (
              <div className="text-center py-6 space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7 text-[#14857C]" />
                </div>
                <div>
                  <h3 className="font-display text-2xl font-semibold text-[#0E6E68] mb-1.5">
                    ¡Propuesta enviada!
                  </h3>
                  <p className="text-sm text-[#63564E] leading-relaxed max-w-sm mx-auto">
                    Recibimos los datos de <strong>{businessName}</strong>. Nos vamos a comunicar a
                    tu WhatsApp para conversar tu idea y acompañarte en la plataforma.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseAndReset}
                  className="px-6 py-3 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-semibold hover:bg-[#0A5652] transition-colors cursor-pointer"
                >
                  Volver a HUELLITAS
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <p className="text-xs sm:text-sm text-[#63564E] leading-relaxed">
                  Llegá a familias que aman a sus mascotas y apoyá al mismo tiempo una plataforma
                  tecnológica gratuita de búsqueda y reencuentro.
                </p>

                {error && (
                  <div className="rounded-xl border border-[#F4B8AE] bg-[#FFF0EC] px-3.5 py-2.5 text-xs text-[#8F2C20]">
                    {error}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="ad-business-name"
                    className="block text-xs font-semibold text-[#0E6E68] mb-1.5"
                  >
                    Nombre del local *
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-[#63564E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="ad-business-name"
                      required
                      type="text"
                      maxLength={FIELD_LIMITS.adBusinessName}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Ej.: Veterinaria Patitas / Pet Shop del Barrio"
                      className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] placeholder:text-[#63564E]/60 focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 focus:border-[#0E6E68]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ad-whatsapp"
                    className="block text-xs font-semibold text-[#0E6E68] mb-1.5"
                  >
                    WhatsApp *
                  </label>
                  <div className="relative">
                    <MessageCircle className="w-4 h-4 text-[#63564E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="ad-whatsapp"
                      required
                      type="tel"
                      minLength={6}
                      maxLength={FIELD_LIMITS.adWhatsapp}
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      placeholder="Ej.: +54 9 11 5555-1234"
                      className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] placeholder:text-[#63564E]/60 focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 focus:border-[#0E6E68]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ad-idea"
                    className="block text-xs font-semibold text-[#0E6E68] mb-1.5"
                  >
                    Contanos tu idea para publicitar en la plataforma *
                  </label>
                  <textarea
                    id="ad-idea"
                    required
                    rows={4}
                    minLength={10}
                    maxLength={FIELD_LIMITS.adIdea}
                    value={idea}
                    onChange={(e) => setIdea(e.target.value)}
                    placeholder="Contanos qué rubro es tu local, qué querés promocionar o cómo te imaginás tu espacio en HUELLITAS..."
                    className="w-full p-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] placeholder:text-[#63564E]/60 resize-none focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 focus:border-[#0E6E68]"
                  />
                  <p className="text-[11px] text-[#63564E] text-right mt-1 tabular-nums">
                    {idea.length} / {FIELD_LIMITS.adIdea}
                  </p>
                </div>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleCloseAndReset}
                    className="px-5 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-sm font-medium text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="huellitas-coral-btn inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-[#FFFBF6] text-sm font-semibold disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? 'Enviando...' : 'Enviar propuesta'}</span>
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
