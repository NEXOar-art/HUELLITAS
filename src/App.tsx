/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { ArrowRight, QrCode, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinderView } from './components/FinderView';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { OwnerDashboard } from './components/OwnerDashboard';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PublicidadModal } from './components/PublicidadModal';
import { PublicPetCard } from './components/PublicPetCard';
import { ShareAppModal } from './components/ShareAppModal';
import { ToastContainer, ToastItem } from './components/Toast';
import { auth, db } from './lib/firebase';
import { HighAccuracyFix } from './lib/geolocation';
import { generateId, parseAppRouteFromUrl } from './lib/utils';
import { AppView, CommunityEvent, Pet, SightingSource } from './types';

const ADMIN_EMAIL = 'gastonrobertogimenez@gmail.com';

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
  const [scanSource, setScanSource] = useState<SightingSource>('qr');
  const [finderEntrySource, setFinderEntrySource] = useState<SightingSource>('web');
  const [finderAutoFocus, setFinderAutoFocus] = useState(false);
  const [initialFinderFix, setInitialFinderFix] = useState<HighAccuracyFix | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [adModalOpen, setAdModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [lostAlerts, setLostAlerts] = useState<Pet[]>([]);
  const [loadingLostAlerts, setLoadingLostAlerts] = useState(false);
  const [communityEvents, setCommunityEvents] = useState<CommunityEvent[]>([]);
  const [loadingCommunityEvents, setLoadingCommunityEvents] = useState(true);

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

  // Community lost-pet alerts subscription — ONLY active for authenticated account holders (membership benefit)
  const uid = user?.uid || '';
  useEffect(() => {
    if (!authReady || !uid) {
      setLostAlerts([]);
      setLoadingLostAlerts(false);
      return;
    }
    setLoadingLostAlerts(true);
    const q = query(
      collection(db, 'pets'),
      where('status', '==', 'lost'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Pet);
        list.sort((a, b) => {
          const ta = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
          const tb = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setLostAlerts(list);
        setLoadingLostAlerts(false);
      },
      (err) => {
        console.warn('HUELLITAS community alerts error:', err);
        setLoadingLostAlerts(false);
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Public 1-click community sighting events — visible to ALL users (with or without membership/account)
  useEffect(() => {
    setLoadingCommunityEvents(true);
    const q = query(
      collection(db, 'communityEvents'),
      where('active', '==', true),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as CommunityEvent);
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setCommunityEvents(list);
        setLoadingCommunityEvents(false);
      },
      (err) => {
        console.warn('HUELLITAS community events error:', err);
        setLoadingCommunityEvents(false);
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
        <div className="min-h-screen bg-[#FFFBF6] text-[#26201D] flex flex-col">
          <Header
            currentView={view}
            user={user}
            lostAlertsCount={user ? lostAlerts.length : 0}
            onNavigate={navigateTo}
            onOpenAuth={() => setAuthModalOpen(true)}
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
                    emailVerified={emailVerified}
                    currentUserUid={user?.uid || ''}
                    currentUserName={user?.displayName || ''}
                    isAdmin={Boolean(emailVerified && user?.email?.toLowerCase() === ADMIN_EMAIL)}
                    lostAlerts={lostAlerts}
                    loadingLostAlerts={loadingLostAlerts}
                    communityEvents={communityEvents}
                    loadingCommunityEvents={loadingCommunityEvents}
                    onOpenPetCard={(code) => openPetCard(code, 'web', false)}
                    onEnterOwner={handleEnterOwner}
                    onEnterFinder={() => navigateTo('finder')}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onOpenShare={() => setShareModalOpen(true)}
                    onOpenAdvertising={() => setAdModalOpen(true)}
                    onNavigate={navigateTo}
                    onNotify={notify}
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
                    isAdmin={Boolean(emailVerified && user?.email?.toLowerCase() === ADMIN_EMAIL)}
                    lostAlerts={lostAlerts}
                    loadingLostAlerts={loadingLostAlerts}
                    communityEvents={communityEvents}
                    loadingCommunityEvents={loadingCommunityEvents}
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onRefreshUser={handleRefreshUser}
                    onSimulateScan={(code, src) => openPetCard(code, src || 'qr', false)}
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
                    <img
                      src="/pwa-192x192.png"
                      alt="Logo de HUELLITAS"
                      className="w-16 h-16 mx-auto rounded-2xl shadow-md mb-4 object-cover"
                    />
                    <p className="text-xs font-medium text-[#D44A3A] mb-1.5">
                      HUELLITAS · QR del collar ({activePetCode})
                    </p>
                    <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68] mb-2">
                      ¿Cómo ingresás a este collar?
                    </h1>
                    <p className="text-sm text-[#63564E] max-w-lg mx-auto">
                      Elegí tu opción para abrir automáticamente la ficha con los datos de
                      contacto o gestionar tu mascota.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <button
                      type="button"
                      onClick={() => setShowNfcGate(false)}
                      className="group text-left rounded-[2rem] bg-[#0E6E68] text-[#FFFBF6] p-7 md:p-8 border border-[#0A5652] hover:-translate-y-1 transition-transform cursor-pointer flex flex-col justify-between min-h-[240px]"
                    >
                      <div>
                        <div className="w-11 h-11 rounded-2xl bg-[#FFFBF6]/12 flex items-center justify-center mb-5">
                          <QrCode className="w-5 h-5 text-[#BCE6DF]" />
                        </div>
                        <h2 className="font-display text-2xl font-semibold mb-2">
                          Te Encontré
                        </h2>
                        <p className="text-sm text-[#FFFBF6]/85 leading-relaxed">
                          Abrí la ficha de la mascota para contactar a su familia y habilitar el
                          GPS y fijar el evento en el mapa.
                        </p>
                      </div>
                      <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#BCE6DF]">
                        <span>Ver ficha de {activePetCode}</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleEnterOwner}
                      className="group text-left rounded-[2rem] bg-[#F8EFE4] text-[#0E6E68] p-7 md:p-8 border border-[#E8D9C8] hover:-translate-y-1 transition-transform cursor-pointer flex flex-col justify-between min-h-[240px]"
                    >
                      <div>
                        <div className="w-11 h-11 rounded-2xl bg-[#0E6E68]/10 text-[#0E6E68] flex items-center justify-center mb-5">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <h2 className="font-display text-2xl font-semibold mb-2">
                          Soy Dueño
                        </h2>
                        <p className="text-sm text-[#63564E] leading-relaxed">
                          Entrá a tu panel privado para ver el mapa exacto, actualizar los datos o
                          marcar que tu mascota llegó a casa.
                        </p>
                      </div>
                      <span className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-[#0E6E68]">
                        <span>Ir a mi panel</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </span>
                    </button>
                  </div>

                  <div className="text-center mt-7">
                    <button
                      type="button"
                      onClick={() => navigateTo('finder')}
                      className="text-xs text-[#63564E] hover:text-[#0E6E68] underline underline-offset-4 cursor-pointer"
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

          <PublicidadModal
            open={adModalOpen}
            currentUserUid={user?.uid || ''}
            onClose={() => setAdModalOpen(false)}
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
