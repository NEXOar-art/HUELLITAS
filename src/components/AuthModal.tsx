import { AnimatePresence, motion } from 'framer-motion';
import { ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { signInWithGoogle } from '../lib/firebase';
import { PawMark } from './PawMark';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError('');
    try {
      await signInWithGoogle();
      onSuccess();
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Cerraste la ventana antes de completar el ingreso.');
      } else if (code === 'auth/popup-blocked') {
        setError('Tu navegador bloqueó la ventana de acceso. Permití ventanas emergentes e intentá de nuevo.');
      } else if (code === 'auth/unauthorized-domain') {
        setError('Este dominio todavía no está autorizado en Firebase Authentication. Agregalo en la consola de Firebase para permitir el acceso con Google.');
      } else if (code === 'auth/network-request-failed') {
        setError('Sin conexión con Google en este momento. Revisá tu internet e intentá de nuevo.');
      } else {
        setError('No pudimos iniciar sesión con Google. Volvé a intentarlo en unos segundos.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#173F35]/40 backdrop-blur-xs p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#FAF8F4] border border-[#E2DACB] p-8 shadow-2xl relative"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="absolute top-5 right-5 p-2 rounded-full text-[#55665E] hover:bg-[#EFEAE0] hover:text-[#173F35] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="w-14 h-14 rounded-2xl bg-[#173F35] text-[#FAF8F4] flex items-center justify-center mb-5">
              <PawMark className="w-7 h-7" />
            </div>

            <h2 className="font-display text-2xl font-semibold text-[#173F35] mb-2">
              Ingresá a HUELLITAS
            </h2>
            <p className="text-sm text-[#55665E] leading-relaxed mb-6">
              Cualquier persona puede entrar con su cuenta de Google para abrir su panel privado
              de propietario, registrar sus mascotas, generar el código QR y configurar el collar NFC.
            </p>

            {error && (
              <div className="mb-4 rounded-2xl border border-[#E7C28D] bg-[#FEF3E2] px-4 py-3 text-xs text-[#7C3508]">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 rounded-2xl bg-[#173F35] text-[#FAF8F4] px-5 py-3.5 text-sm font-medium hover:bg-[#102E26] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FAF8F4"
                  d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-.9 2.2-1.9 2.9v2.4h3.1c1.8-1.7 3.1-4.2 3.1-7.2z"
                />
                <path
                  fill="#D5E3DA"
                  d="M12 22c2.7 0 5-.9 6.7-2.6l-3.1-2.4c-.9.6-2.1 1-3.6 1-2.7 0-5-1.8-5.8-4.3H3v2.5C4.7 19.6 8.1 22 12 22z"
                />
                <path
                  fill="#E3ECE6"
                  d="M6.2 13.7c-.2-.6-.3-1.1-.3-1.7s.1-1.2.3-1.7V7.8H3C2.4 9.1 2 10.5 2 12s.4 2.9 1 4.2l3.2-2.5z"
                />
                <path
                  fill="#FAF8F4"
                  d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.4 3 7.8l3.2 2.5C7 7.8 9.3 6 12 6z"
                />
              </svg>
              <span>{loading ? 'Conectando...' : 'Continuar con Google'}</span>
            </button>

            <div className="mt-6 pt-5 border-t border-[#E2DACB] flex items-start gap-2.5 text-xs text-[#55665E] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#5E8B76] shrink-0 mt-0.5" />
              <span>
                Tu dirección y coordenadas exactas permanecen privadas y protegidas en
                HUELLITAS. Quienes escanean el collar solo ven una zona aproximada.
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
