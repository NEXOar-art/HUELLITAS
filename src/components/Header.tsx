import { motion } from 'framer-motion';
import { BellRing, Home, Search, ShieldCheck, SmartphoneNfc } from 'lucide-react';
import { User } from 'firebase/auth';
import { AppView } from '../types';

interface HeaderProps {
  currentView: AppView;
  user: User | null;
  lostAlertsCount?: number;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
}

export function Header({
  currentView,
  user,
  lostAlertsCount = 0,
  onNavigate,
  onOpenAuth,
}: HeaderProps) {
  const navItems: { id: AppView; label: string }[] = [
    { id: 'landing', label: 'Inicio' },
    { id: 'owner', label: 'Soy Dueño' },
    { id: 'finder', label: 'Te Encontré' },
    { id: 'admin', label: 'Administrar' },
  ];

  const handleNavClick = (id: AppView) => {
    onNavigate(id);
  };

  return (
    <>
      <header className="no-print sticky top-0 z-40 h-16 w-full bg-[#FFFBF6]/92 backdrop-blur-md border-b border-[#E8D9C8]/90">
        <div className="max-w-7xl mx-auto h-full px-3.5 sm:px-5 md:px-8 flex items-center justify-between gap-2 sm:gap-4 md:gap-6">
          {/* Zone 1: Official App Logo + Single-line Brand wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-2 sm:gap-2.5 text-[#0E6E68] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer min-w-0"
          >
            <img
              src="/pwa-192x192.png"
              alt="Logo HUELLITAS APP THREE"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl shadow-sm shrink-0 object-cover"
            />
            <span className="font-display text-[13px] min-[400px]:text-sm sm:text-lg lg:text-xl font-semibold tracking-tight truncate">
              HUELLITAS APP THREE
            </span>
          </button>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#63564E]"
          >
            {navItems.map((item) => {
              const active =
                currentView === item.id ||
                (item.id === 'finder' && currentView === 'pet');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active ? 'text-[#0E6E68]' : 'hover:text-[#D44A3A]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <motion.span
                      layoutId="nav-underline"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full huellitas-logo-gradient"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action button */}
          <div className="flex items-center gap-2 shrink-0">
            {user && lostAlertsCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onNavigate('landing');
                  window.setTimeout(() => {
                    document
                      .getElementById('alertas-comunitarias')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }, 260);
                }}
                title={`${lostAlertsCount} alerta${lostAlertsCount === 1 ? '' : 's'} comunitaria${lostAlertsCount === 1 ? '' : 's'} activa${lostAlertsCount === 1 ? '' : 's'}`}
                aria-label={`Ver ${lostAlertsCount} alertas comunitarias activas`}
                className="relative inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[#FFF0EC] border border-[#F4B8AE] text-[#B33628] text-xs font-semibold hover:bg-[#FFE4DC] transition-colors cursor-pointer"
              >
                <span className="relative flex h-2.5 w-2.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D44A3A] opacity-85" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#D44A3A]" />
                </span>
                <BellRing className="w-3.5 h-3.5" />
                <span className="tabular-nums">{lostAlertsCount}</span>
              </button>
            )}

            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className="px-3 sm:px-4 py-2 rounded-xl huellitas-coral-btn text-[#FFFBF6] text-xs sm:text-sm font-medium active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mi panel
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 sm:px-4 py-2 rounded-xl huellitas-coral-btn text-[#FFFBF6] text-xs sm:text-sm font-medium active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Iniciar sesión
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Compact mobile thumb-zone navigation (keeps sticky total well under 15%) */}
      <nav
        aria-label="Navegación móvil"
        className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-[#FFFBF6]/95 backdrop-blur-md border-t border-[#E8D9C8] grid grid-cols-3"
      >
        <button
          type="button"
          onClick={() => onNavigate('landing')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
            currentView === 'landing' ? 'text-[#0E6E68]' : 'text-[#63564E]'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Inicio</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('owner')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
            currentView === 'owner' ? 'text-[#0E6E68]' : 'text-[#63564E]'
          }`}
        >
          <ShieldCheck className="w-5 h-5" />
          <span>Soy Dueño</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('finder')}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
            currentView === 'finder' || currentView === 'pet'
              ? 'text-[#0E6E68]'
              : 'text-[#63564E]'
          }`}
        >
          {currentView === 'pet' ? (
            <SmartphoneNfc className="w-5 h-5" />
          ) : (
            <Search className="w-5 h-5" />
          )}
          <span>Te Encontré</span>
        </button>
      </nav>
    </>
  );
}
