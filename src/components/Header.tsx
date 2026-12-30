import { motion } from 'framer-motion';
import { Home, Search, Share2, ShieldCheck, SmartphoneNfc } from 'lucide-react';
import { User } from 'firebase/auth';
import { AppView } from '../types';

interface HeaderProps {
  currentView: AppView;
  user: User | null;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  onOpenShare: () => void;
}

export function Header({
  currentView,
  user,
  onNavigate,
  onOpenAuth,
  onOpenShare,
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
        <div className="max-w-7xl mx-auto h-full px-5 md:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Official App Logo + Single-line Brand wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="inline-flex items-center gap-2.5 text-[#0E6E68] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img
              src="/pwa-192x192.png"
              alt="Logo HUELLITAS"
              className="w-9 h-9 rounded-xl shadow-sm shrink-0 object-cover"
            />
            <span className="font-display text-xl font-semibold tracking-tight">
              HUELLITAS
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

          {/* Zone 3: Share + 1 persuasive coral primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenShare}
              aria-label="Compartir HUELLITAS con QR o enlace"
              title="Compartir HUELLITAS"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-sm font-medium hover:bg-[#F8EFE4] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Compartir</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className="px-4 py-2 rounded-xl huellitas-coral-btn text-[#FFFBF6] text-sm font-medium active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                Mi panel
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-4 py-2 rounded-xl huellitas-coral-btn text-[#FFFBF6] text-sm font-medium active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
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
