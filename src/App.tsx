/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { onAuthStateChanged, User } from 'firebase/auth';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FinderView } from './components/FinderView';
import { Header } from './components/Header';
import { LandingView } from './components/LandingView';
import { OwnerDashboard } from './components/OwnerDashboard';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PublicPetCard } from './components/PublicPetCard';
import { ToastContainer, ToastItem } from './components/Toast';
import { auth } from './lib/firebase';
import { generateId, parsePetRouteFromUrl } from './lib/utils';
import { AppView, SightingSource } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [view, setView] = useState<AppView>('landing');
  const [activePetCode, setActivePetCode] = useState<string | null>(null);
  const [scanSource, setScanSource] = useState<SightingSource>('nfc');
  const [authModalOpen, setAuthModalOpen] = useState(false);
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
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Resolve deep-linked NFC / QR route: /mascota/CODIGO
  useEffect(() => {
    const syncFromUrl = () => {
      const code = parsePetRouteFromUrl();
      if (code) {
        setActivePetCode(code);
        setScanSource('nfc');
        setView('pet');
      }
    };
    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const navigateTo = useCallback((nextView: AppView) => {
    setView(nextView);
    if (nextView !== 'pet') {
      setActivePetCode(null);
      if (window.location.pathname.startsWith('/mascota/')) {
        window.history.pushState({}, '', '/');
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openPetCard = useCallback((code: string, source: SightingSource = 'nfc') => {
    setActivePetCode(code);
    setScanSource(source);
    setView('pet');
    window.history.pushState({}, '', `/mascota/${encodeURIComponent(code)}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleEnterOwner = useCallback(() => {
    if (!user) {
      setView('owner');
      setAuthModalOpen(true);
    } else {
      navigateTo('owner');
    }
  }, [user, navigateTo]);

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <div className="min-h-screen bg-[#FAF8F4] text-[#1E2B26] flex flex-col">
          <Header
            currentView={view}
            user={user}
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
                    onEnterOwner={handleEnterOwner}
                    onEnterFinder={() => navigateTo('finder')}
                    onOpenAuth={() => setAuthModalOpen(true)}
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
                    onOpenAuth={() => setAuthModalOpen(true)}
                    onSimulateScan={(code) => openPetCard(code, 'nfc')}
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
                    onOpenPetCode={(code, src) => openPetCard(code, src || 'web')}
                    onNotify={notify}
                  />
                </motion.div>
              )}

              {view === 'pet' && activePetCode && (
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
            onSuccess={() => {
              notify('Sesión iniciada correctamente en HUELLITAS.', 'success');
              navigateTo('owner');
            }}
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
