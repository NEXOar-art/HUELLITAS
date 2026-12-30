/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { ArrowRight, ShieldCheck, SmartphoneNfc } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinderView } from './components/FinderView';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { OwnerDashboard } from './components/OwnerDashboard';
import { PawMark } from './components/PawMark';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PublicPetCard } from './components/PublicPetCard';
import { ShareAppModal } from './components/ShareAppModal';
import { ToastContainer, ToastItem } from './components/Toast';
import { auth } from './lib/firebase';
import { HighAccuracyFix } from './lib/geolocation';
import { generateId, parseAppRouteFromUrl } from './lib/utils';
import { AppView, SightingSource } from './types';

function getAppBasePath(): string {
  const rawBase = import.meta.env.BASE_URL || '/';
  return rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [view, setView] = useState<AppView>('landing');
  const [activePetCode, setActivePetCode] = useState<string | null>(null);
  const [showNfcGate, setShowNfcGate] = useState(false);
  const [scanSource, setScanSource] = useState<SightingSource>('nfc');
  const [finderEntrySource, setFinderEntrySource] = useState<SightingSource>('web');
  const [finderAutoFocus, setFinderAutoFocus] = useState(false);
  const [initialFinderFix, setInitialFinderFix] = useState<HighAccuracyFix | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (message: string, tone: 'success' | 'info' | 'warning' = 'info') => {
      const id = generateId('t');
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    []
  );

  // Sync Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(
      auth,
      (nextUser) => {
        setUser(nextUser);
        setEmailVerified(Boolean(nextUser?.emailVerified));
        setAuthReady(true);
      },
      (err) => {
        console.error('HUELLITAS Auth error:', err);
        setUser(null);
        setEmailVerified(false);
        setAuthReady(true);
      }
    );
    return unsub;
  }, []);

  // Resolve deep-linked QR / NFC routes:
  // - QR (?mascota=CODIGO&origen=qr or /mascota/CODIGO?origen=qr) -> opens full pet card directly
  // - NFC (?modo=encontre&origen=nfc) -> opens "Te Encontré" ready to enter the collar code
  // - Legacy path (/mascota/CODIGO without origen=qr) -> opens dual-entry gate ("Soy Dueño" / "Te Encontré")
  useEffect(() => {
    const syncFromUrl = () => {
      const route = parseAppRouteFromUrl();
      if (route.view === 'pet' && route.petCode) {
        setActivePetCode(route.petCode);
        setScanSource(route.source);
        setShowNfcGate(!route.openDirectly);
        setFinderAutoFocus(false);
        setView('pet');
      } else if (route.view === 'finder') {
        setActivePetCode(null);
        setShowNfcGate(false);
        setInitialFinderFix(null);
        setFinderEntrySource(route.source);
        setFinderAutoFocus(true);
        setView('finder');
      } else {
        setActivePetCode(null);
        setShowNfcGate(false);
        setInitialFinderFix(null);
        setFinderAutoFocus(false);
        setView('landing');
      }
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const navigateTo = useCallback((nextView: AppView, nextFinderSource: SightingSource = 'web') => {
    const basePath = getAppBasePath();
    setView(nextView);
    if (nextView === 'finder') {
      setFinderEntrySource(nextFinderSource);
      setFinderAutoFocus(nextFinderSource === 'nfc');
      setActivePetCode(null);
      setShowNfcGate(false);
      const nextUrl =
        nextFinderSource === 'nfc' ? `${basePath}?modo=encontre&origen=nfc` : basePath;
      if (window.location.pathname !== basePath || window.location.search !== (nextFinderSource === 'nfc' ? '?modo=encontre&origen=nfc' : '')) {
        window.history.pushState({}, '', nextUrl);
      }
    } else if (nextView !== 'pet') {
      setActivePetCode(null);
      setShowNfcGate(false);
      setFinderAutoFocus(false);
      setInitialFinderFix(null);
      if (
        window.location.pathname.includes('/mascota/') ||
        window.location.pathname.includes('/te-encontre') ||
        window.location.search.includes('mascota=') ||
        window.location.search.includes('modo=')
      ) {
        window.history.pushState({}, '', basePath);
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openPetCard = useCallback(
    (
      code: string,
      source: SightingSource = 'qr',
      withGate = false,
      gpsFix: HighAccuracyFix | null = null
    ) => {
      const basePath = getAppBasePath();
      setActivePetCode(code);
      setScanSource(source);
      setShowNfcGate(withGate);
      setFinderAutoFocus(false);
      setInitialFinderFix(gpsFix);
      setView('pet');
      const nextUrl = `${basePath}?mascota=${encodeURIComponent(code)}&origen=${encodeURIComponent(source)}`;
      window.history.pushState({}, '', nextUrl);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleEnterOwner = useCallback(() => {
    setShowNfcGate(false);
    if (!user) {
      setView('owner');
      setAuthModalOpen(true);
    } else {
      navigateTo('owner');
    }
  }, [user, navigateTo]);

  const handleRefreshUser = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const isNowVerified = Boolean(auth.currentUser.emailVerified);
      setUser(auth.currentUser);
      setEmailVerified(isNowVerified);
      if (isNowVerified) {
        notify('¡Correo verificado! Ya podés guardar y administrar tus mascotas.', 'success');
      } else {
        notify('Todavía no detectamos la confirmación. Revisá tu casilla o la carpeta de spam.', 'info');
      }
    } catch {
      notify('No pudimos actualizar tu sesión. Probá nuevamente en unos segundos.', 'warning');
    }
  }, [notify]);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#FAF8F4] text-[#1E2B26] flex flex-col">
          <Header
            currentView={view}
            user={user}
            onNavigate={navigateTo}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenShare={() => setShareModalOpen(true)}
          />

          <main className="flex-1">
            <AnimatePresence mode="wait">
              {view === 'landing' && (
                <motion.div
                  key="view-landing"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                >
                  <LandingView
                    isSignedIn={Boolean(user)}
                    onEnterOwner={handleEnterOwner}
                    onEnterFinder={() => navigateTo('finder')}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onOpenShare={() => setShareModalOpen(true)}
                    onNavigate={navigateTo}
                  />
                </motion.div>
              )}

              {view === 'owner' && (
                <motion.div
                  key="view-owner"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                >
                  <OwnerDashboard
                    user={user}
                    authReady={authReady}
                    emailVerified={emailVerified}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onRefreshUser={handleRefreshUser}
                    onSimulateScan={(code, src) => openPetCard(code, src || 'qr', false)}
                    onSimulateNfcEntry={() => navigateTo('finder', 'nfc')}
                    onNotify={notify}
                  />
                </motion.div>
              )}

              {view === 'finder' && (
                <motion.div
                  key="view-finder"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                >
                  <FinderView
                    entrySource={finderEntrySource}
                    autoFocusCode={finderAutoFocus}
                    onOpenPetCode={(code, src, gpsFix) =>
                      openPetCard(code, src || 'web', false, gpsFix ?? null)
                    }
                    onNotify={notify}
                  />
                </motion.div>
              )}

              {view === 'admin' && (
                <motion.div
                  key="view-admin"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                >
                  <AdminPanel
                    user={user}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onNotify={notify}
                  />
                </motion.div>
              )}

              {view === 'pet' && activePetCode && showNfcGate && (
                <motion.div
                  key={`view-nfc-gate-${activePetCode}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.26 }}
                  className="max-w-4xl mx-auto px-5 md:px-8 py-12 md:py-16 pb-24"
                >
                  <div className="text-center mb-9">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-[#173F35] text-[#FAF8F4] flex items-center justify-center mb-4">
                      <PawMark className="w-7 h-7" />
                    </div>
                    <p className="text-xs font-medium text-[#5E8B76] mb-1.5">
                      HUELLITAS · Collar detectado ({activePetCode})
                    </p>
                    <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#173F35] mb-2">
                      ¿Cómo ingresás a este collar?
                    </h1>
                    <p className="text-sm text-[#55665E] max-w-lg mx-auto">
                      Elegí tu opción para abrir automáticamente la ficha con los datos de
                      contacto o gestionar tu mascota.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <button
                      type="button"
                      onClick={() => setShowNfcGate(false)}
                      className="group text-left rounded-[2rem] bg-[#173F35] text-[#FAF8F4] p-7 md:p-8 border border-[#102E26] hover:-translate-y-1 transition-transform cursor-pointer flex flex-col justify-between min-h-[240px]"
                    >
                      <div>
                        <div className="w-11 h-11 rounded-2xl bg-[#FAF8F4]/12 flex items-center justify-center mb-5">
                          <SmartphoneNfc className="w-5 h-5 text-[#D5E3DA]" />
                        </div>
                        <h2 className="font-display text-2xl font-semibold mb-2">
                          Te Encontré
                        </h2>
                        <p className="text-sm text-[#FAF8F4]/85 leading-relaxed">
                          Abrí la ficha de la mascota para contactar a su familia y habilitar el
                          GPS y fijar el evento en el mapa.
                        </p>
                      </div>
                      <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#D5E3DA]">
                        <span>Ver ficha de {activePetCode}</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleEnterOwner}
                      className="group text-left rounded-[2rem] bg-[#EFEAE0] text-[#173F35] p-7 md:p-8 border border-[#E2DACB] hover:-translate-y-1 transition-transform cursor-pointer flex flex-col justify-between min-h-[240px]"
                    >
                      <div>
                        <div className="w-11 h-11 rounded-2xl bg-[#173F35]/10 text-[#173F35] flex items-center justify-center mb-5">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <h2 className="font-display text-2xl font-semibold mb-2">
                          Soy Dueño
                        </h2>
                        <p className="text-sm text-[#55665E] leading-relaxed">
                          Entrá a tu panel privado para ver el mapa exacto, actualizar los datos o
                          marcar que tu mascota llegó a casa.
                        </p>
                      </div>
                      <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#173F35]">
                        <span>Ir a mi panel</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </button>
                  </div>

                  <div className="text-center mt-7">
                    <button
                      type="button"
                      onClick={() => navigateTo('finder')}
                      className="text-xs text-[#55665E] hover:text-[#173F35] underline underline-offset-4 cursor-pointer"
                    >
                      Ingresar otro código del collar
                    </button>
                  </div>
                </motion.div>
              )}

              {view === 'pet' && activePetCode && !showNfcGate && (
                <motion.div
                  key={`view-pet-${activePetCode}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24 }}
                >
                  <PublicPetCard
                    petCode={activePetCode}
                    source={scanSource}
                    initialGpsFix={initialFinderFix}
                    onBack={() => navigateTo('finder')}
                    onNotify={notify}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          <AuthModal
            open={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            onSuccess={(msg) => {
              notify(msg || 'Sesión iniciada correctamente en HUELLITAS.', 'success');
              navigateTo('owner');
            }}
          />

          <ShareAppModal
            open={shareModalOpen}
            onClose={() => setShareModalOpen(false)}
            onNotify={notify}
          />

          <ToastContainer
            toasts={toasts}
            onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
          />

          <OfflineIndicator />
        </div>
      </MotionConfig>
    </ErrorBoundary>
  );
}
