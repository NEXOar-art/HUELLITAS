import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  BellRing,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Lock,
  MapPin,
  Megaphone,
  PlayCircle,
  QrCode,
  Radio,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppView, CommunityEvent, Pet } from '../types';
import { CommunityAlertsMap } from './CommunityAlertsMap';
import { Huellitas3DScene } from './Huellitas3DScene';
import { MembershipCard } from './MembershipCard';
import { AmbientPawTrail, PawMark } from './PawMark';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

gsap.registerPlugin(ScrollTrigger);

interface LandingViewProps {
  isSignedIn: boolean;
  emailVerified?: boolean;
  currentUserUid?: string;
  currentUserName?: string;
  isAdmin?: boolean;
  lostAlerts: Pet[];
  loadingLostAlerts: boolean;
  communityEvents: CommunityEvent[];
  loadingCommunityEvents: boolean;
  onOpenPetCard: (petCode: string) => void;
  onEnterOwner: () => void;
  onEnterFinder: () => void;
  onOpenAuth: () => void;
  onOpenShare: () => void;
  onOpenAdvertising: () => void;
  onNavigate: (view: AppView) => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

export function LandingView({
  isSignedIn,
  emailVerified = false,
  currentUserUid = '',
  currentUserName = '',
  isAdmin = false,
  lostAlerts,
  loadingLostAlerts,
  communityEvents,
  loadingCommunityEvents,
  onOpenPetCard,
  onEnterOwner,
  onEnterFinder,
  onOpenAuth,
  onOpenShare,
  onOpenAdvertising,
  onNavigate,
  onNotify,
}: LandingViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const ctx = gsap.context(() => {
      gsap.from('.gsap-hero', {
        y: 26,
        opacity: 0,
        duration: 0.78,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      gsap.utils.toArray<HTMLElement>('.gsap-reveal').forEach((el) => {
        gsap.from(el, {
          y: 30,
          opacity: 0,
          duration: 0.72,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            once: true,
          },
        });
      });
    }, root);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={rootRef} className="relative overflow-hidden">
      <AmbientPawTrail />

      {/* Subtle warm logo-palette wash behind hero preserving clean cream space */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 w-[520px] h-[520px] rounded-full bg-[radial-gradient(circle,rgba(244,107,92,0.14)_0%,rgba(246,148,71,0.10)_38%,rgba(31,166,155,0.06)_68%,transparent_80%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[260px] -left-28 w-[420px] h-[420px] rounded-full bg-[radial-gradient(circle,rgba(31,166,155,0.11)_0%,rgba(242,193,78,0.08)_48%,transparent_76%)]"
      />

      {/* HERO SECTION */}
      <section className="relative max-w-7xl mx-auto px-5 md:px-8 pt-10 md:pt-16 pb-14 md:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Copy Column */}
          <div className="lg:col-span-6 flex flex-col justify-center">
            <h1 className="gsap-hero font-display text-[clamp(1.75rem,4.4vw,3.45rem)] font-semibold tracking-tight leading-[1.08] text-[#0E6E68] flex items-center gap-3 sm:gap-3.5 mb-3">
              <img
                src="/pwa-192x192.png"
                alt="Logo HUELLITAS APP THREE"
                className="w-12 h-12 md:w-14 md:h-14 rounded-2xl shadow-md object-cover shrink-0"
              />
              <span>HUELLITAS APP THREE</span>
            </h1>

            <p className="gsap-hero font-display text-xl md:text-2xl text-[#26201D]/90 mb-5">
              Cada huella merece volver a casa.
            </p>

            <p className="gsap-hero text-[15px] md:text-base text-[#63564E] leading-relaxed max-w-xl mb-6">
              Conectamos perros, gatos, loritos, tortugas, conejos y cualquier mascota perdida con
              las personas que pueden ayudarla a regresar a casa. Creá tu cuenta gratis, descargá
              el código QR para poner en tu propio collar y aprovechá la geolocalización de alta
              precisión.
            </p>

            {/* Exclusive blinking community alert icon — ONLY visible for signed-in account holders */}
            {isSignedIn && (
              <div className="gsap-hero mb-6">
                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById('alertas-comunitarias')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={`group w-full sm:w-auto inline-flex items-center gap-3.5 px-4 py-3 rounded-2xl border text-left transition-colors cursor-pointer ${
                    lostAlerts.length > 0
                      ? 'bg-[#FFF0EC] border-[#F4B8AE] hover:bg-[#FFE4DC]'
                      : 'bg-[#E0F4F1]/80 border-[#9FD5CC] hover:bg-[#E0F4F1]'
                  }`}
                >
                  <span className="relative flex items-center justify-center w-10 h-10 shrink-0">
                    {lostAlerts.length > 0 ? (
                      <>
                        <span className="huellitas-gps-ring" />
                        <span className="huellitas-gps-ring huellitas-gps-ring-delayed" />
                        <span className="huellitas-gps-core-blink relative z-10 w-9 h-9 rounded-full bg-[#D44A3A] text-[#FFFBF6] flex items-center justify-center">
                          <BellRing className="w-4 h-4" />
                        </span>
                      </>
                    ) : (
                      <span className="relative z-10 w-9 h-9 rounded-full bg-[#0E6E68] text-[#FFFBF6] flex items-center justify-center">
                        <Radio className="w-4 h-4" />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`text-xs font-semibold leading-tight ${
                        lostAlerts.length > 0 ? 'text-[#B33628]' : 'text-[#0E6E68]'
                      }`}
                    >
                      {lostAlerts.length > 0
                        ? `${lostAlerts.length} ${
                            lostAlerts.length === 1
                              ? 'alerta comunitaria activa en el mapa'
                              : 'alertas comunitarias activas en el mapa'
                          }`
                        : 'Red comunitaria activa · Sin alertas ahora'}
                    </p>
                    <p className="text-[11px] text-[#63564E] mt-0.5">
                      {lostAlerts.length > 0
                        ? 'Tocá acá para verlas sobre el mapa y ayudar a encontrarlas'
                        : 'Beneficio de tu cuenta gratuita · Tocá para abrir el mapa de red'}
                    </p>
                  </div>
                  <ArrowRight
                    className={`w-4 h-4 shrink-0 group-hover:translate-x-1 transition-transform ${
                      lostAlerts.length > 0 ? 'text-[#D44A3A]' : 'text-[#0E6E68]'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Primary Hero Actions */}
            <div className="gsap-hero flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 mb-5">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.015 }}
                whileTap={{ scale: 0.98 }}
                onClick={onEnterOwner}
                className="huellitas-coral-btn inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-[#FFFBF6] text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Registrar mi mascota</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={onEnterFinder}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#E0F4F1] text-[#0E6E68] text-sm font-semibold hover:bg-[#BCE6DF] border border-[#9FD5CC]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Encontré una mascota</span>
              </motion.button>

              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center justify-center px-5 py-3.5 rounded-2xl border border-[#E8D9C8] bg-white text-[#26201D] text-sm font-medium hover:bg-[#F8EFE4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Iniciar sesión
                </button>
              )}
            </div>

            <div className="gsap-hero flex flex-wrap items-center gap-3 pt-1">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={onOpenShare}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E8D9C8] bg-white/90 text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[#D44A3A]" />
                <span>Compartir app y QR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('video-tutorial')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E8D9C8] bg-white/90 text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] transition-colors cursor-pointer"
              >
                <PlayCircle className="w-3.5 h-3.5 text-[#D44A3A]" />
                <span>Ver video tutorial</span>
              </button>
              <button
                type="button"
                onClick={onOpenAdvertising}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#F4B8AE] bg-[#FFF0EC] text-[#B33628] text-xs font-semibold hover:bg-[#FFE4DC] transition-colors cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5 text-[#D44A3A]" />
                <span>Publicitá tu local</span>
              </button>
            </div>
          </div>

          {/* Right Hero Photography */}
          <div className="gsap-hero lg:col-span-6 relative flex">
            <div className="group relative w-full rounded-[2rem] overflow-hidden border border-[#E8D9C8] bg-[#F8EFE4] min-h-[300px] lg:min-h-[430px] shadow-[0_24px_60px_-28px_rgba(38,32,29,0.28)]">
              <SafeImage
                src="/src/assets/images/hero_huellitas_pet_1798487640443.jpg"
                alt="Perro Golden Retriever con collar y medalla inteligente de HUELLITAS"
                className="w-full h-full object-cover lg:absolute lg:inset-0 huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
                fallbackLabel="HUELLITAS"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A5652]/70 via-[#26201D]/10 to-transparent" />
              <div className="absolute top-0 left-0 right-0 h-1.5 huellitas-logo-gradient" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-[#FFFBF6]">
                <div>
                  <p className="font-display text-lg font-medium">
                    Código QR gratuito para tu propio collar
                  </p>
                  <p className="text-xs text-[#FFFBF6]/90">
                    Un solo escaneo con la cámara abre la ficha y registra el avistamiento con permiso.
                  </p>
                </div>
                <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-[#FFFBF6]/20 backdrop-blur-md items-center justify-center shrink-0 huellitas-float">
                  <QrCode className="w-5 h-5" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DUAL-ENTRY PORTAL: SOY DUEÑO vs TE ENCONTRÉ */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pb-20">
        <div className="gsap-reveal mb-8">
          <p className="text-xs font-semibold text-[#D44A3A] mb-1.5">
            Dos ingresos pensados para cada momento
          </p>
          <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68]">
            Elegí cómo querés usar HUELLITAS
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ENTRY 1: SOY DUEÑO */}
          <motion.button
            type="button"
            onClick={onEnterOwner}
            whileHover={{ y: -6 }}
            whileTap={{ scale: 0.99 }}
            className="gsap-reveal group text-left rounded-[2rem] bg-[#0E6E68] text-[#FFFBF6] p-7 md:p-9 border border-[#0A5652] overflow-hidden relative flex flex-col justify-between min-h-[340px] shadow-[0_18px_45px_-22px_rgba(14,110,104,0.55)] cursor-pointer"
          >
            <div className="relative z-10">
              <div className="w-12 h-12 rounded-2xl bg-[#FFFBF6]/14 flex items-center justify-center mb-6 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-6 h-6 text-[#F2C14E]" />
              </div>
              <p className="text-xs font-medium text-[#BCE6DF] mb-2">
                Ingreso gratuito para propietarios
              </p>
              <h3 className="font-display text-3xl font-semibold mb-3">
                Soy Dueño
              </h3>
              <p className="text-sm text-[#FFFBF6]/85 leading-relaxed max-w-md mb-6">
                Registrá tus mascotas gratis, subí sus fotografías, descargá tu propio código QR
                listo para poner en el collar que elijas y consultá el mapa privado exacto de
                cada avistamiento.
              </p>
              <ul className="space-y-2 text-xs text-[#E0F4F1] mb-8">
                <li>· Ficha y descarga del QR 100% gratis para tu propio collar</li>
                <li>· Historial médico con fecha, hora, veterinaria y profesional</li>
                <li>· Ubicación GPS exacta y chat privado con quien la encuentre</li>
              </ul>
            </div>

            <div className="relative z-10 flex items-center gap-2 text-sm font-semibold text-[#FFF0EC]">
              <span>Entrar al panel del propietario</span>
              <ArrowRight className="w-4 h-4 text-[#F2C14E] group-hover:translate-x-1.5 transition-transform" />
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 text-[#FFFBF6]/[0.06] group-hover:rotate-12 group-hover:scale-110 transition-transform duration-500"
            >
              <PawMark className="w-56 h-56" />
            </div>
          </motion.button>

          {/* ENTRY 2: TE ENCONTRÉ */}
          <motion.button
            type="button"
            onClick={onEnterFinder}
            whileHover={{ y: -6 }}
            whileTap={{ scale: 0.99 }}
            className="gsap-reveal group text-left rounded-[2rem] bg-[#F8EFE4] text-[#26201D] p-7 md:p-9 border border-[#E8D9C8] overflow-hidden relative flex flex-col justify-between min-h-[340px] cursor-pointer"
          >
            <div className="relative z-10">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF0EC] text-[#D44A3A] flex items-center justify-center mb-6 group-hover:scale-105 transition-transform">
                <QrCode className="w-6 h-6" />
              </div>
              <p className="text-xs font-medium text-[#D44A3A] mb-2">Ingreso solidario sin registro</p>
              <h3 className="font-display text-3xl font-semibold text-[#0E6E68] mb-3">
                Te Encontré
              </h3>
              <p className="text-sm text-[#63564E] leading-relaxed max-w-md mb-6">
                ¿Encontraste una mascota con collar HUELLITAS? Escaneá su código QR con la cámara,
                ingresá su código único o explorá las alertas activas para avisar a su familia en
                segundos.
              </p>
              <ul className="space-y-2 text-xs text-[#63564E] mb-8">
                <li>· Registro automático del avistamiento al aceptar GPS</li>
                <li>· Cuidados especiales, alergias y contacto directo</li>
                <li>· Sin necesidad de crear cuenta para ayudar</li>
              </ul>
            </div>

            <div className="relative z-10 flex items-center gap-2 text-sm font-semibold text-[#0E6E68]">
              <span>Ayudar a una mascota ahora</span>
              <ArrowRight className="w-4 h-4 text-[#D44A3A] group-hover:translate-x-1.5 transition-transform" />
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 text-[#D44A3A]/[0.06] group-hover:-rotate-12 group-hover:scale-110 transition-transform duration-500"
            >
              <PawMark className="w-56 h-56" />
            </div>
          </motion.button>
        </div>
      </section>

      {/* COMMUNITY ALERTS & 1-CLICK SIGHTINGS MAP (Visible to ALL users, with or without membership) */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pb-20">
        <div className="gsap-reveal">
          <CommunityAlertsMap
            id="alertas-comunitarias"
            lostPets={lostAlerts}
            loading={loadingLostAlerts}
            communityEvents={communityEvents}
            loadingEvents={loadingCommunityEvents}
            isSignedIn={isSignedIn}
            emailVerified={emailVerified}
            currentUserUid={currentUserUid}
            currentUserName={currentUserName}
            isAdmin={isAdmin}
            onOpenPetCard={onOpenPetCard}
            onOpenAuth={onOpenAuth}
            onNotify={onNotify}
          />
        </div>
      </section>

      {/* INTERACTIVE 3D SMART MEDALLION (THREE.JS) */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pb-20">
        <div className="gsap-reveal grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-6 order-2 lg:order-1">
            <Huellitas3DScene />
          </div>
          <div className="lg:col-span-6 order-1 lg:order-2">
            <p className="text-xs font-semibold text-[#D44A3A] mb-2">
              Tecnología pensada para durar y emocionar
            </p>
            <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68] leading-tight mb-4">
              Conocé la medalla 3D con el espacio para tu QR gratuito
            </h2>
            <p className="text-sm md:text-[15px] text-[#63564E] leading-relaxed mb-6">
              Observá en rotación continua la medalla y cómo se despega la placa trasera que marca
              exactamente dónde va tu código QR gratuito. Sin chips ni costos extra: cargás la
              ficha, descargás el QR y lo ponés en el collar que ya usa tu mascota.
            </p>
            <div className="space-y-4 mb-8">
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#FFF0EC] text-[#D44A3A] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#26201D]">Lectura QR instantánea</h3>
                  <p className="text-xs text-[#63564E] leading-relaxed">
                    Sin apps extra: cualquier celular abre la ficha protegida apuntando la cámara.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center shrink-0">
                  <Radio className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#26201D]">GPS filtrado de ±60 metros</h3>
                  <p className="text-xs text-[#63564E] leading-relaxed">
                    Filtro Kalman y dirección exacta en calle para ubicar a tu perro o gato rápido.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-xl bg-[#F8EFE4] text-[#D44A3A] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#26201D]">Privacidad familiar blindada</h3>
                  <p className="text-xs text-[#63564E] leading-relaxed">
                    En público solo se ve la zona aproximada; la dirección y punto exacto son solo tuyos.
                  </p>
                </div>
              </div>
            </div>
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.015 }}
              whileTap={{ scale: 0.98 }}
              onClick={onEnterOwner}
              className="huellitas-coral-btn inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl text-[#FFFBF6] text-sm font-semibold cursor-pointer"
            >
              <span>Proteger a mi mascota ahora</span>
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section
        id="como-funciona"
        className="bg-[#F8EFE4]/60 border-y border-[#E8D9C8] py-16 md:py-24"
      >
        <div className="max-w-7xl mx-auto px-5 md:px-8">
          <div className="gsap-reveal max-w-2xl mb-12">
            <p className="text-xs font-semibold text-[#D44A3A] mb-1.5">Cómo funciona</p>
            <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68] mb-3">
              De un simple escaneo al abrazo en casa
            </h2>
            <p className="text-sm md:text-base text-[#63564E] leading-relaxed">
              Diseñamos cada paso para que ayudar a una mascota perdida sea inmediato, cálido y
              totalmente respetuoso de la privacidad.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                num: '01.',
                icon: QrCode,
                accentBg: 'bg-[#FFF0EC] text-[#D44A3A]',
                title: 'Código QR gratuito para tu propio collar',
                desc: 'Al cargar la ficha gratis recibís un código irrepetible y tu QR listo para descargar, imprimir y poner en el collar que elijas.',
              },
              {
                num: '02.',
                icon: MapPin,
                accentBg: 'bg-[#E0F4F1] text-[#0E6E68]',
                title: 'Aviso con permiso de ubicación',
                desc: 'Al escanear el collar se abre «¡Gracias por ayudar a esta mascota!» y el navegador solicita permiso GPS para registrar el avistamiento automáticamente.',
              },
              {
                num: '03.',
                icon: Lock,
                accentBg: 'bg-[#F8EFE4] text-[#0E6E68]',
                title: 'Mapa público protegido y mapa privado exacto',
                desc: 'La vista pública solo muestra una zona aproximada. El propietario recibe la ubicación exacta, la precisión GPS y el historial completo.',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.num}
                  className="gsap-reveal bg-[#FFFBF6] border border-[#E8D9C8] rounded-3xl p-7 hover:border-[#F4B8AE] transition-colors"
                >
                  <div className="flex items-center justify-between mb-6">
                    <span className="font-mono text-xs font-medium text-[#D44A3A] tabular-nums">
                      {step.num}
                    </span>
                    <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${step.accentBg}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2.5">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#63564E] leading-relaxed">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* VISUAL STORY SPLIT */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 py-16 md:py-24">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          <motion.div
            whileHover={{ y: -5 }}
            className="gsap-reveal group rounded-3xl overflow-hidden border border-[#E8D9C8] bg-white flex flex-col"
          >
            <div className="aspect-[4/3] overflow-hidden">
              <SafeImage
                src="/src/assets/images/finder_collar_scan_1798487639448.jpg"
                alt="Persona escaneando el collar HUELLITAS de un perro con su teléfono en el parque"
                className="w-full h-full object-cover huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
              />
            </div>
            <div className="p-6 md:p-7 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2">
                  Ayudar sin complicaciones
                </h3>
                <p className="text-sm text-[#63564E] leading-relaxed">
                  Al escanear el código QR del collar aparecen al instante la fotografía, los
                  cuidados necesarios y el contacto autorizado por su familia.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterFinder}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#D44A3A] hover:text-[#B33628] transition-colors cursor-pointer"
              >
                <span>Probar ingreso «Te Encontré»</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>

          <motion.div
            whileHover={{ y: -5 }}
            className="gsap-reveal group rounded-3xl overflow-hidden border border-[#E8D9C8] bg-white flex flex-col"
          >
            <div className="aspect-[4/3] overflow-hidden">
              <SafeImage
                src="/src/assets/images/owner_reunion_moment_1798487639877.jpg"
                alt="Propietaria abrazando felizmente a su perro reencontrado gracias a HUELLITAS"
                className="w-full h-full object-cover huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
              />
            </div>
            <div className="p-6 md:p-7 flex-1 flex flex-col justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2">
                  Privacidad cuidada en cada familia
                </h3>
                <p className="text-sm text-[#63564E] leading-relaxed">
                  Solo el propietario autenticado ve su dirección, datos veterinarios y las
                  coordenadas exactas de cada aviso registrado en HUELLITAS.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterOwner}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0E6E68] hover:text-[#14857C] transition-colors cursor-pointer"
              >
                <span>Ir a «Soy Dueño»</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>

        {/* FEATURED CAT & OWNER STORY */}
        <motion.div
          whileHover={{ y: -4 }}
          className="gsap-reveal group mt-6 rounded-[2rem] overflow-hidden border border-[#E8D9C8] bg-white grid grid-cols-1 lg:grid-cols-12 items-stretch"
        >
          <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[320px] lg:min-h-[380px] aspect-[3/2] lg:aspect-auto overflow-hidden bg-[#F8EFE4]">
            <SafeImage
              src="/src/assets/images/cat_owner_reunion_1798598278176.jpg"
              alt="Dueña sonriendo mientras abraza a su gato con collar y medalla identificatoria HUELLITAS en un jardín soleado"
              className="w-full h-full object-cover object-[center_28%] lg:absolute lg:inset-0 huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
              fallbackLabel="Gatos y perros protegidos con HUELLITAS"
            />
          </div>
          <div className="lg:col-span-5 p-7 md:p-9 lg:p-10 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#D44A3A] mb-2">
              Perros y gatos · Hogar protegido
            </p>
            <h3 className="font-display text-2xl md:text-3xl font-semibold text-[#0E6E68] leading-tight mb-3 text-balance">
              También pensado para quienes se escapan en silencio
            </h3>
            <p className="text-sm md:text-[15px] text-[#63564E] leading-relaxed mb-6">
              Los gatos curiosos pueden alejarse de un balcón o una puerta abierta en segundos.
              Con su código QR gratuito en el collar que prefieras, cualquier vecino lo escanea,
              accede a sus cuidados sin ver tus datos privados y te envía el punto GPS exacto para
              que vuelva a tus brazos.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onEnterOwner}
                className="huellitas-coral-btn inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-[#FFFBF6] text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Registrar a mi gato o perro</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onEnterFinder}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0E6E68] hover:text-[#14857C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Tengo un código</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
        {/* DIVERSE FAMILIES & PETS GALLERY (Dogs, Cats, Parrots, Turtles, Rabbits & More) */}
        <div id="galeria-familias" className="gsap-reveal mt-16 md:mt-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#D44A3A] mb-1.5">
                Una red abierta para todas las familias
              </p>
              <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68] mb-2">
                No solo perros y gatos: cada mascota cuenta
              </h2>
              <p className="text-sm md:text-[15px] text-[#63564E] leading-relaxed">
                Con o sin cuenta, podés publicar alertas con foto y ubicación de un lorito, una
                tortuga, un conejo o cualquier compañero que se haya alejado de su familia.
              </p>
            </div>
            <button
              type="button"
              onClick={onEnterOwner}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0E6E68] hover:text-[#14857C] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Registrar a mi mascota</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                src: '/src/assets/images/family_parrot_pet_1798849871498.jpg',
                alt: 'Mamá e hijo sonriendo junto a su lorito verde en casa',
                tag: 'Aves y loritos',
                title: 'Lorito con su familia',
                desc: 'Si se vuela o se desorienta, una foto rápida en el mapa ayuda a ubicarlo enseguida.',
                accent: 'text-[#0E6E68]',
              },
              {
                src: '/src/assets/images/family_turtle_garden_1798849872119.jpg',
                alt: 'Familia observando con alegría a su tortuga en el jardín',
                tag: 'Tortugas y reptiles',
                title: 'Tortuga en el jardín',
                desc: 'Registrá sus marcas y publicá alertas si se escapa por una puerta o jardín abierto.',
                accent: 'text-[#14857C]',
              },
              {
                src: '/src/assets/images/family_rabbit_home_1798849872504.jpg',
                alt: 'Familia abrazada en el sillón acariciando a su conejo',
                tag: 'Conejos y pequeños',
                title: 'Conejo en casa',
                desc: 'Historial veterinario, cuidados especiales y red de búsqueda para pequeños compañeros.',
                accent: 'text-[#B45309]',
              },
              {
                src: '/src/assets/images/family_dog_cat_park_1798849890662.jpg',
                alt: 'Familia compartiendo una tarde en el parque con su perro y su gato',
                tag: 'Hogares multiespecie',
                title: 'Familia unida',
                desc: 'Protegé a todos tus compañeros desde una sola cuenta y ayudá a otros vecinos.',
                accent: 'text-[#D44A3A]',
              },
            ].map((item) => (
              <motion.figure
                key={item.title}
                whileHover={{ y: -5 }}
                className="group rounded-3xl overflow-hidden border border-[#E8D9C8] bg-white flex flex-col shadow-[0_12px_32px_-24px_rgba(38,32,29,0.22)]"
              >
                <div className="aspect-[4/3] overflow-hidden bg-[#F8EFE4]">
                  <SafeImage
                    src={item.src}
                    alt={item.alt}
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700"
                    fallbackLabel={item.title}
                  />
                </div>
                <figcaption className="p-5 flex-1 flex flex-col">
                  <p className={`text-[11px] font-semibold mb-1 ${item.accent}`}>{item.tag}</p>
                  <h3 className="font-display text-lg font-semibold text-[#0E6E68] mb-1.5 leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#63564E] leading-relaxed">{item.desc}</p>
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
      </section>

      {/* EMBEDDED VIDEO TUTORIAL (YOUTUBE SHORT) */}
      <section id="video-tutorial" className="max-w-7xl mx-auto px-5 md:px-8 pb-20 scroll-mt-24">
        <div className="gsap-reveal rounded-[2rem] border border-[#E8D9C8] bg-white p-6 sm:p-8 lg:p-10 shadow-[0_18px_45px_-28px_rgba(38,32,29,0.22)] overflow-hidden relative">
          <div className="absolute top-0 left-0 right-0 h-1.5 huellitas-logo-gradient" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-5 flex justify-center">
              <div className="w-full max-w-[300px] sm:max-w-[320px] rounded-[1.85rem] p-2 bg-[#F8EFE4] border border-[#E8D9C8] shadow-[0_22px_50px_-24px_rgba(14,110,104,0.35)]">
                <div className="relative w-full aspect-[9/16] rounded-[1.4rem] overflow-hidden bg-[#1B1715]">
                  <iframe
                    src="https://www.youtube-nocookie.com/embed/U6t10kOlEwE?rel=0&modestbranding=1"
                    title="Video tutorial de HUELLITAS APP THREE"
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 text-center lg:text-left flex flex-col items-center lg:items-start">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF0EC] border border-[#F4B8AE]/70 text-xs font-semibold text-[#D44A3A] mb-4">
                <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Video tutorial · Consultalo cuando lo necesites</span>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl md:text-4xl font-semibold text-[#0E6E68] leading-tight mb-3 text-balance">
                Aprendé a usar HUELLITAS en un minuto
              </h2>

              <p className="text-sm md:text-[15px] text-[#63564E] leading-relaxed max-w-xl mb-6">
                Dejamos este video corto siempre a mano para que puedas repasarlo desde tu celular
                o computadora cuando quieras registrar una mascota, compartir una alerta o guiar a
                otra persona en la red solidaria.
              </p>

              <ul className="w-full max-w-xl space-y-2.5 text-left text-sm text-[#26201D] mb-7">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0E6E68] shrink-0 mt-0.5" />
                  <span>Paso a paso visual pensado para verlo rápido en formato vertical.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0E6E68] shrink-0 mt-0.5" />
                  <span>Disponible para todos los usuarios, tengan o no cuenta iniciada.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0E6E68] shrink-0 mt-0.5" />
                  <span>Si tu navegador bloquea el reproductor, podés abrirlo directo en YouTube.</span>
                </li>
              </ul>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center lg:justify-start gap-3 w-full sm:w-auto">
                <a
                  href="https://youtube.com/shorts/U6t10kOlEwE?feature=share"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="huellitas-coral-btn inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-[#FFFBF6] text-sm font-semibold whitespace-nowrap shrink-0 transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Abrir en YouTube</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    document
                      .getElementById('alertas-comunitarias')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-[#E0F4F1] text-[#0E6E68] border border-[#9FD5CC]/70 text-sm font-semibold hover:bg-[#BCE6DF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Ir al mapa de alertas</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FREE DOWNLOADABLE PET CARE GUIDE (PDF) */}
      <section id="guia-cuidado" className="max-w-7xl mx-auto px-5 md:px-8 pb-20">
        <div className="gsap-reveal rounded-[2rem] overflow-hidden border border-[#E8D9C8] bg-gradient-to-br from-[#0E6E68] via-[#0E6E68] to-[#0A5652] text-[#FFFBF6] grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-[0_24px_60px_-30px_rgba(14,110,104,0.55)]">
          <div className="lg:col-span-8 p-7 md:p-10 lg:p-12 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F2C14E] mb-3">
              <BookOpen className="w-4 h-4 shrink-0" />
              <span>Descarga libre y gratuita · Guía práctica en PDF (5 páginas)</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl md:text-4xl font-semibold leading-tight mb-3 text-balance">
              Guía Integral para el Cuidado de Perros y Gatos
            </h2>
            <p className="text-sm md:text-[15px] text-[#E0F4F1] leading-relaxed max-w-2xl mb-6">
              Descargá nuestra guía práctica lista para leer o imprimir desde cualquier celular o
              computadora, sin necesidad de iniciar sesión. Reúne recomendaciones esenciales para
              cuidar mejor a tu perro o gato todos los días.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs text-[#BCE6DF] mb-8 max-w-2xl">
              <p>· Los 10 consejos esenciales de cuidado diario</p>
              <p>· Controles veterinarios según etapa de vida</p>
              <p>· Microchip y collar con chapita o QR</p>
              <p>· Qué hacer si encontrás una mascota perdida</p>
              <p>· Socialización de cachorros y adultos</p>
              <p>· Alimentos tóxicos, botiquín y primeros auxilios</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="/assets/aistudio/Gu_a_Integral_para_el_Cuidado_de_Mascotas_8badeb0e.pdf"
                download="Guia-Integral-para-el-Cuidado-de-Perros-y-Gatos.pdf"
                className="huellitas-coral-btn inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl text-[#FFFBF6] text-sm font-semibold whitespace-nowrap shrink-0 transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
              >
                <Download className="w-4 h-4" />
                <span>Descargar guía (PDF)</span>
              </a>
              <a
                href="/assets/aistudio/Gu_a_Integral_para_el_Cuidado_de_Mascotas_8badeb0e.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-[#FFFBF6]/12 border border-[#FFFBF6]/25 text-[#FFFBF6] text-sm font-medium hover:bg-[#FFFBF6]/20 transition-colors whitespace-nowrap shrink-0"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Leer en pantalla</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-4 bg-[#FFFBF6]/8 border-t lg:border-t-0 lg:border-l border-[#FFFBF6]/15 p-7 md:p-9 flex flex-col items-center justify-center text-center">
            <div className="w-full max-w-[230px] rounded-2xl bg-[#FFFBF6] text-[#26201D] p-5 shadow-2xl border border-[#E8D9C8] rotate-1 hover:rotate-0 transition-transform duration-300">
              <div className="h-1.5 rounded-full huellitas-logo-gradient mb-4" />
              <p className="text-[10px] font-semibold tracking-wider text-[#D44A3A] uppercase mb-1">
                Tenencia responsable
              </p>
              <p className="font-display text-lg font-semibold text-[#0E6E68] leading-snug mb-3">
                Guía Integral para el Cuidado de Perros y Gatos
              </p>
              <div className="rounded-xl overflow-hidden aspect-[4/3] mb-3 bg-[#F8EFE4]">
                <SafeImage
                  src="/src/assets/images/cat_owner_reunion_1798598278176.jpg"
                  alt="Portada ilustrada de la Guía Integral para el Cuidado de Perros y Gatos"
                  className="w-full h-full object-cover object-[center_25%]"
                />
              </div>
              <p className="text-[11px] font-medium text-[#63564E]">
                PDF · 5 páginas · Acceso libre
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* COMMUNITY DONATION ($5.000) & ADVERTISING SECTION */}
      <section id="comunidad-y-publicidad" className="max-w-7xl mx-auto px-5 md:px-8 pb-20 scroll-mt-24">
        <div className="gsap-reveal grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col">
            <MembershipCard variant="public" onNotify={onNotify} />
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-[#F4B8AE] bg-gradient-to-br from-[#FFF0EC] via-[#FFFBF6] to-[#F8EFE4] p-5 md:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-white border border-[#F4B8AE] text-[#D44A3A] flex items-center justify-center">
                <Megaphone className="w-5 h-5" />
              </div>
              <p className="text-[11px] font-semibold text-[#D44A3A]">
                Espacio para comercios y veterinarias
              </p>
              <h3 className="font-display text-xl md:text-2xl font-semibold text-[#0E6E68] leading-snug">
                Publicitá en HUELLITAS
              </h3>
              <p className="text-xs sm:text-sm text-[#63564E] leading-relaxed">
                ¿Tenés un pet shop, veterinaria, guardería o emprendimiento? Contanos tu idea para
                llegar a toda la comunidad y ayudar a sostener esta plataforma gratuita de búsqueda
                de mascotas.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAdvertising}
              className="huellitas-coral-btn w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl text-[#FFFBF6] text-sm font-semibold transition-transform hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer"
            >
              <Megaphone className="w-4 h-4" />
              <span>Quiero publicitar mi local</span>
            </button>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="no-print border-t border-[#E8D9C8] bg-[#FFFBF6] pt-10 pb-24 md:pb-10">
        <div className="max-w-7xl mx-auto px-5 md:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="inline-flex items-center gap-2.5 text-[#0E6E68] mb-1.5 cursor-pointer"
            >
              <img
                src="/pwa-192x192.png"
                alt="Logo HUELLITAS APP THREE"
                className="w-7 h-7 rounded-lg shadow-xs object-cover"
              />
              <span className="font-display text-lg font-semibold">HUELLITAS APP THREE</span>
            </button>
            <p className="text-xs text-[#63564E]">
              Cada huella merece volver a casa · Privacidad protegida por diseño.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#63564E]">
            <button
              type="button"
              onClick={onEnterOwner}
              className="hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              Soy Dueño
            </button>
            <button
              type="button"
              onClick={onEnterFinder}
              className="hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              Te Encontré
            </button>
            <button
              type="button"
              onClick={() => {
                document
                  .getElementById('video-tutorial')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              Video tutorial
            </button>
            <button
              type="button"
              onClick={onOpenAdvertising}
              className="hover:text-[#0E6E68] font-medium text-[#D44A3A] transition-colors cursor-pointer"
            >
              Publicidad
            </button>
            <button
              type="button"
              onClick={onOpenShare}
              className="hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              Compartir
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="hover:text-[#0E6E68] transition-colors cursor-pointer"
            >
              Administrar
            </button>
            <span>© {new Date().getFullYear()} HUELLITAS APP THREE</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
