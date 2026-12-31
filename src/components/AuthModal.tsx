import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  resetPasswordWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase';
import { PawMark } from './PawMark';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message?: string) => void;
}

type AuthMode = 'login' | 'signup' | 'reset';

function mapAuthError(code: string, fallback: string): string {
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Cerraste la ventana antes de completar el ingreso.';
    case 'auth/popup-blocked':
      return 'Tu navegador bloqueó la ventana de acceso. Permití ventanas emergentes e intentá de nuevo.';
    case 'auth/unauthorized-domain':
      return 'Este dominio todavía no está autorizado en Firebase Authentication. Agregalo en la consola de Firebase para permitir el acceso.';
    case 'auth/network-request-failed':
      return 'Sin conexión en este momento. Revisá tu internet e intentá de nuevo.';
    case 'auth/operation-not-allowed':
      return 'El acceso con correo y contraseña aún no está habilitado en Firebase Authentication. Activalo en Firebase Console > Authentication > Sign-in method.';
    case 'auth/invalid-email':
      return 'Ingresá una dirección de correo electrónico válida.';
    case 'auth/user-disabled':
      return 'Esta cuenta fue deshabilitada. Si creés que es un error, contactá soporte.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Correo o contraseña incorrectos. Revisá tus datos o creá una cuenta nueva.';
    case 'auth/email-already-in-use':
      return 'Ya existe una cuenta registrada con ese correo. Probá iniciar sesión.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos seguidos. Esperá unos minutos antes de volver a probar.';
    default:
      return fallback;
  }
}

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [error, setError] = useState('');
  const [unauthorizedHost, setUnauthorizedHost] = useState('');
  const [copiedHost, setCopiedHost] = useState(false);
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setUnauthorizedHost('');
    setCopiedHost(false);
    setInfo('');
    setLoadingGoogle(false);
    setLoadingEmail(false);
  }, [open]);

  const busy = loadingGoogle || loadingEmail;

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setInfo('');
  };

  const handleGoogleSignIn = async () => {
    setLoadingGoogle(true);
    setError('');
    setUnauthorizedHost('');
    setInfo('');
    try {
      await signInWithGoogle();
      onSuccess('Sesión iniciada con Google en HUELLITAS.');
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
        setUnauthorizedHost(window.location.hostname);
      }
      setError(
        mapAuthError(
          code,
          'No pudimos iniciar sesión con Google. Volvé a intentarlo en unos segundos.'
        )
      );
    } finally {
      setLoadingGoogle(false);
    }
  };

  const handleCopyHost = async () => {
    if (!unauthorizedHost) return;
    try {
      await navigator.clipboard.writeText(unauthorizedHost);
      setCopiedHost(true);
      window.setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard blocked in some browsers
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Ingresá una dirección de correo electrónico válida.');
      return;
    }

    if (mode === 'reset') {
      setLoadingEmail(true);
      try {
        await resetPasswordWithEmail(cleanEmail);
        setInfo(
          'Te enviamos un correo para restablecer tu contraseña. Revisá también la carpeta de spam.'
        );
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        setError(
          mapAuthError(
            code,
            'No pudimos enviar el correo de recuperación. Verificá la dirección e intentá de nuevo.'
          )
        );
      } finally {
        setLoadingEmail(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setError('Las contraseñas no coinciden. Revisalas antes de continuar.');
      return;
    }

    setLoadingEmail(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(cleanEmail, password, displayName);
        setPassword('');
        setConfirmPassword('');
        onSuccess(
          'Cuenta creada en HUELLITAS. Te enviamos un correo para verificar tu dirección.'
        );
        onClose();
      } else {
        await signInWithEmail(cleanEmail, password);
        setPassword('');
        onSuccess('Sesión iniciada correctamente en HUELLITAS.');
        onClose();
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      setError(
        mapAuthError(
          code,
          mode === 'signup'
            ? 'No pudimos crear la cuenta en este momento.'
            : 'No pudimos iniciar sesión con ese correo y contraseña.'
        )
      );
    } finally {
      setLoadingEmail(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E6E68]/40 backdrop-blur-xs p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 sm:p-8 shadow-2xl relative"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="absolute top-5 right-5 p-2 rounded-full text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] flex items-center justify-center shrink-0">
                <PawMark className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#0E6E68] leading-tight">
                  {mode === 'signup'
                    ? 'Creá tu cuenta'
                    : mode === 'reset'
                    ? 'Recuperar contraseña'
                    : 'Ingresá a HUELLITAS'}
                </h2>
                <p className="text-xs text-[#63564E]">
                  Con Google o con tu correo y contraseña
                </p>
              </div>
            </div>

            {mode !== 'reset' && (
              <>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={busy}
                  className="w-full flex items-center justify-center gap-3 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] px-5 py-3 text-sm font-medium hover:bg-[#0A5652] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#FFFBF6"
                      d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-.9 2.2-1.9 2.9v2.4h3.1c1.8-1.7 3.1-4.2 3.1-7.2z"
                    />
                    <path
                      fill="#BCE6DF"
                      d="M12 22c2.7 0 5-.9 6.7-2.6l-3.1-2.4c-.9.6-2.1 1-3.6 1-2.7 0-5-1.8-5.8-4.3H3v2.5C4.7 19.6 8.1 22 12 22z"
                    />
                    <path
                      fill="#E0F4F1"
                      d="M6.2 13.7c-.2-.6-.3-1.1-.3-1.7s.1-1.2.3-1.7V7.8H3C2.4 9.1 2 10.5 2 12s.4 2.9 1 4.2l3.2-2.5z"
                    />
                    <path
                      fill="#FFFBF6"
                      d="M12 6c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.4 3 7.8l3.2 2.5C7 7.8 9.3 6 12 6z"
                    />
                  </svg>
                  <span>
                    {loadingGoogle ? 'Conectando con Google...' : 'Continuar con Google'}
                  </span>
                </button>

                <div className="my-5 flex items-center gap-3 text-[11px] text-[#63564E]">
                  <span className="h-px flex-1 bg-[#E8D9C8]" />
                  <span>o con tu correo electrónico</span>
                  <span className="h-px flex-1 bg-[#E8D9C8]" />
                </div>

                {/* Mode switcher: Login vs Signup */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F8EFE4] border border-[#E8D9C8] mb-4">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      mode === 'login'
                        ? 'bg-white text-[#0E6E68] shadow-xs'
                        : 'text-[#63564E] hover:text-[#0E6E68]'
                    }`}
                  >
                    Iniciar sesión
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-white text-[#0E6E68] shadow-xs'
                        : 'text-[#63564E] hover:text-[#0E6E68]'
                    }`}
                  >
                    Crear cuenta
                  </button>
                </div>
              </>
            )}

            {error && (
              <div className="mb-4 rounded-2xl border border-[#F4B8AE] bg-[#FFF0EC] px-4 py-3 text-xs text-[#8F2C20] leading-relaxed space-y-2.5">
                <p>{error}</p>
                {unauthorizedHost && (
                  <div className="space-y-2 pt-1 border-t border-[#F4B8AE]/70">
                    <p className="text-[11px] font-medium">
                      1. Copiá este dominio y agregalo en <strong>Dominios autorizados</strong> de
                      Firebase Console:
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-[#F4B8AE] font-mono text-[10px] text-[#26201D] truncate">
                        {unauthorizedHost}
                      </code>
                      <button
                        type="button"
                        onClick={() => void handleCopyHost()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0E6E68] text-[#FFFBF6] text-[10px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedHost ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                    <a
                      href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E6E68] underline underline-offset-2"
                    >
                      <span>Abrir Dominios autorizados en Firebase Console</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <p className="text-[10px] text-[#8F2C20]/90">
                      Mientras tanto, también podés entrar abajo con tu correo y contraseña.
                    </p>
                  </div>
                )}
              </div>
            )}

            {info && (
              <div className="mb-4 rounded-2xl border border-[#9FD5CC] bg-[#E0F4F1] px-4 py-3 text-xs text-[#0E6E68] leading-relaxed flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{info}</span>
              </div>
            )}

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-[11px] font-medium text-[#63564E] mb-1"
                  >
                    Nombre o familia (opcional)
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-[#14857C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-display-name"
                      type="text"
                      maxLength={80}
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ej.: Familia Gómez"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-[11px] font-medium text-[#63564E] mb-1"
                >
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#14857C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="auth-password"
                      className="text-[11px] font-medium text-[#63564E]"
                    >
                      Contraseña
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => switchMode('reset')}
                        className="text-[11px] text-[#14857C] hover:text-[#0E6E68] underline underline-offset-2 cursor-pointer"
                      >
                        ¿Olvidaste tu contraseña?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#14857C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full h-11 pl-10 pr-10 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {mode === 'signup' && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-[11px] font-medium text-[#63564E] mb-1"
                  >
                    Repetir contraseña
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#14857C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repetí tu contraseña"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm text-[#26201D] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-[#E0F4F1] text-[#0E6E68] text-sm font-medium hover:bg-[#BCE6DF] active:scale-[0.99] transition-all disabled:opacity-60 cursor-pointer mt-1"
              >
                {loadingEmail
                  ? 'Procesando...'
                  : mode === 'signup'
                  ? 'Crear cuenta con correo'
                  : mode === 'reset'
                  ? 'Enviar enlace de recuperación'
                  : 'Entrar con correo y contraseña'}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full text-center text-xs text-[#63564E] hover:text-[#0E6E68] underline underline-offset-2 pt-1 cursor-pointer"
                >
                  Volver a iniciar sesión
                </button>
              )}
            </form>

            <div className="mt-5 pt-4 border-t border-[#E8D9C8] flex items-start gap-2.5 text-[11px] text-[#63564E] leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-[#14857C] shrink-0 mt-0.5" />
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
