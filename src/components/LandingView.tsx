import { motion } from 'framer-motion';
import {
  ArrowRight,
  Lock,
  MapPin,
  QrCode,
  Search,
  Share2,
  ShieldCheck,
  SmartphoneNfc,
} from 'lucide-react';
import { AppView } from '../types';
import { AmbientPawTrail, PawMark } from './PawMark';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

interface LandingViewProps {
  isSignedIn: boolean;
  onEnterOwner: () => void;
  onEnterFinder: () => void;
  onOpenAuth: () => void;
  onOpenShare: () => void;
  onNavigate: (view: AppView) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function LandingView({
  isSignedIn,
  onEnterOwner,
  onEnterFinder,
  onOpenAuth,
  onOpenShare,
  onNavigate,
}: LandingViewProps) {
  return (
    <div className="relative overflow-hidden">
      <AmbientPawTrail />

      {/* HERO SECTION */}
      <section className="relative max-w-7xl mx-auto px-5 md:px-8 pt-10 md:pt-16 pb-14 md:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Copy Column */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EASE_OUT }}
            className="lg:col-span-6 flex flex-col justify-center"
          >
            <p className="text-xs font-medium tracking-wide text-[#5E8B76] mb-3">
              Identificación NFC · Códigos QR · Geolocalización
            </p>

            <h1 className="font-display text-[clamp(2.5rem,5vw,4rem)] font-semibold tracking-tight leading-[1.06] text-[#173F35] flex items-center gap-3 mb-3">
              <span>HUELLITAS</span>
              <motion.span
                animate={{ rotate: [-6, 8, -4, 0] }}
                transition={{ duration: 1.6, delay: 0.4, ease: 'easeInOut' }}
                className="inline-flex text-[#5E8B76]"
              >
                <PawMark className="w-10 h-10 md:w-12 md:h-12" />
              </motion.span>
            </h1>

            <p className="font-display text-xl md:text-2xl text-[#1E2B26]/90 mb-5">
              Cada huella merece volver a casa.
            </p>

            <p className="text-[15px] md:text-base text-[#55665E] leading-relaxed max-w-xl mb-8">
              Conectamos mascotas perdidas con las personas que pueden ayudarlas a regresar a
              casa. Gracias a la tecnología NFC, los códigos QR y la geolocalización, encontrar
              a su familia puede ser más sencillo.
            </p>

            {/* Primary Hero Actions */}
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={onEnterOwner}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Registrar mi mascota</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>

              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                onClick={onEnterFinder}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#E3ECE6] text-[#173F35] text-sm font-medium hover:bg-[#D5E3DA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Encontré una mascota</span>
              </motion.button>

              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center justify-center px-5 py-3.5 rounded-2xl border border-[#E2DACB] bg-white text-[#1E2B26] text-sm font-medium hover:bg-[#EFEAE0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Iniciar sesión
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <PWAInstallButton compact />
              <button
                type="button"
                onClick={onOpenShare}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E2DACB] bg-white/90 text-[#173F35] text-xs font-medium hover:bg-[#EFEAE0] transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Compartir app y QR</span>
              </button>
            </div>
          </motion.div>

          {/* Right Hero Photography */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.12, ease: EASE_OUT }}
            className="lg:col-span-6 relative flex"
          >
            <div className="group relative w-full rounded-[2rem] overflow-hidden border border-[#E2DACB] bg-[#EFEAE0] min-h-[300px] lg:min-h-[420px]">
              <SafeImage
                src="/src/assets/images/hero_huellitas_pet_1798487640443.jpg"
                alt="Perro Golden Retriever con collar verde profundo y medalla inteligente de HUELLITAS"
                className="w-full h-full object-cover lg:absolute lg:inset-0 huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
                fallbackLabel="HUELLITAS"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#102E26]/65 via-transparent to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4 text-[#FAF8F4]">
                <div>
                  <p className="font-display text-lg font-medium">
                    Collar inteligente NFC y QR
                  </p>
                  <p className="text-xs text-[#FAF8F4]/85">
                    Un solo acercamiento abre la ficha y registra el avistamiento con permiso.
                  </p>
                </div>
                <div className="hidden sm:flex w-11 h-11 rounded-2xl bg-[#FAF8F4]/20 backdrop-blur-md items-center justify-center shrink-0 huellitas-float">
                  <SmartphoneNfc className="w-5 h-5" />
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* DUAL-ENTRY PORTAL: SOY DUEÑO vs TE ENCONTRÉ */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 pb-20">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.55, ease: EASE_OUT }}
          className="mb-8"
        >
          <p className="text-xs font-medium text-[#5E8B76] mb-1.5">Dos ingresos pensados para cada momento</p>
          <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#173F35]">
            Elegí cómo querés usar HUELLITAS
          </h2>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ENTRY 1: SOY DUEÑO */}
          <motion.button
            type="button"
            onClick={onEnterOwner}
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            whileHover={{ y: -6 }}
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="group text-left rounded-[2rem] bg-[#173F35] text-[#FAF8F4] p-7 md:p-9 border border-[#102E26] overflow-hidden relative flex flex-col justify-between min-h-[340px] cursor-pointer"
          >
            <div className="relative z-10">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F4]/12 flex items-center justify-center mb-6 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-6 h-6 text-[#D5E3DA]" />
              </div>
              <p className="text-xs text-[#D5E3DA] mb-2">Ingreso para propietarios</p>
              <h3 className="font-display text-3xl font-semibold mb-3">
                Soy Dueño
              </h3>
              <p className="text-sm text-[#FAF8F4]/82 leading-relaxed max-w-md mb-6">
                Registrá tus mascotas, subí sus fotografías, generá su código único, grabá la
                etiqueta NFC, descargá el código QR y consultá el mapa privado exacto de cada
                avistamiento.
              </p>
              <ul className="space-y-2 text-xs text-[#D5E3DA] mb-8">
                <li>· Fichas médicas, cuidados y privacidad de contacto</li>
                <li>· Activación y pausa instantánea de avisos automáticos</li>
                <li>· Historial privado con ubicación GPS exacta</li>
              </ul>
            </div>

            <div className="relative z-10 flex items-center gap-2 text-sm font-medium text-[#FAF8F4]">
              <span>Entrar al panel del propietario</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
            </div>

            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 text-[#FAF8F4]/[0.05] group-hover:rotate-12 group-hover:scale-110 transition-transform duration-500"
            >
              <PawMark className="w-56 h-56" />
            </motion.div>
          </motion.button>

          {/* ENTRY 2: TE ENCONTRÉ */}
          <motion.button
            type="button"
            onClick={onEnterFinder}
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            whileHover={{ y: -6 }}
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.5, ease: EASE_OUT }}
            className="group text-left rounded-[2rem] bg-[#EFEAE0] text-[#1E2B26] p-7 md:p-9 border border-[#E2DACB] overflow-hidden relative flex flex-col justify-between min-h-[340px] cursor-pointer"
          >
            <div className="relative z-10">
              <div className="w-12 h-12 rounded-2xl bg-[#173F35]/10 text-[#173F35] flex items-center justify-center mb-6 group-hover:scale-105 transition-transform">
                <SmartphoneNfc className="w-6 h-6" />
              </div>
              <p className="text-xs text-[#5E8B76] mb-2">Ingreso solidario sin registro</p>
              <h3 className="font-display text-3xl font-semibold text-[#173F35] mb-3">
                Te Encontré
              </h3>
              <p className="text-sm text-[#55665E] leading-relaxed max-w-md mb-6">
                ¿Encontraste una mascota con collar HUELLITAS? Escaneá su etiqueta NFC, ingresá
                su código único o explorá las alertas activas para avisar a su familia en
                segundos.
              </p>
              <ul className="space-y-2 text-xs text-[#55665E] mb-8">
                <li>· Registro automático del avistamiento al aceptar GPS</li>
                <li>· Cuidados especiales, alergias y contacto directo</li>
                <li>· Sin necesidad de crear cuenta para ayudar</li>
              </ul>
            </div>

            <div className="relative z-10 flex items-center gap-2 text-sm font-medium text-[#173F35]">
              <span>Ayudar a una mascota ahora</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1.5 transition-transform" />
            </div>

            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute -right-10 -bottom-10 text-[#173F35]/[0.06] group-hover:-rotate-12 group-hover:scale-110 transition-transform duration-500"
            >
              <PawMark className="w-56 h-56" />
            </motion.div>
          </motion.button>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section
        id="como-funciona"
        className="bg-[#EFEAE0]/60 border-y border-[#E2DACB] py-16 md:py-24"
      >
        <div className="max-w-7xl mx-auto px-5 md:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-medium text-[#5E8B76] mb-1.5">Cómo funciona</p>
            <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#173F35] mb-3">
              De un simple escaneo al abrazo en casa
            </h2>
            <p className="text-sm md:text-base text-[#55665E] leading-relaxed">
              Diseñamos cada paso para que ayudar a una mascota perdida sea inmediato, cálido y
              totalmente respetuoso de la privacidad.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                num: '01.',
                icon: QrCode,
                title: 'Identificación única NFC y QR',
                desc: 'Cada mascota recibe un código irrepetible y una URL pública lista para grabar en su collar NFC o imprimir como código QR.',
              },
              {
                num: '02.',
                icon: MapPin,
                title: 'Aviso con permiso de ubicación',
                desc: 'Al escanear el collar se abre «¡Gracias por ayudar a esta mascota!» y el navegador solicita permiso GPS para registrar el avistamiento automáticamente.',
              },
              {
                num: '03.',
                icon: Lock,
                title: 'Mapa público protegido y mapa privado exacto',
                desc: 'La vista pública solo muestra una zona aproximada. El propietario recibe la ubicación exacta, la precisión GPS y el historial completo.',
              },
            ].map((step, i) => {
              const Icon = step.icon;
              return (
                <motion.div
                  key={step.num}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.5, delay: i * 0.1, ease: EASE_OUT }}
                  className="bg-[#FAF8F4] border border-[#E2DACB] rounded-3xl p-7"
                >
                  <div className="flex items-center justify-between mb-6">
                    <span className="font-mono text-xs text-[#5E8B76] tabular-nums">
                      {step.num}
                    </span>
                    <div className="w-10 h-10 rounded-2xl bg-[#E3ECE6] text-[#173F35] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-[#173F35] mb-2.5">
                    {step.title}
                  </h3>
                  <p className="text-sm text-[#55665E] leading-relaxed">{step.desc}</p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* VISUAL STORY SPLIT */}
      <section className="max-w-7xl mx-auto px-5 md:px-8 py-16 md:py-24">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.6, ease: EASE_OUT }}
            whileHover={{ y: -5 }}
            className="group rounded-3xl overflow-hidden border border-[#E2DACB] bg-white flex flex-col"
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
                <h3 className="font-display text-xl font-semibold text-[#173F35] mb-2">
                  Ayudar sin complicaciones
                </h3>
                <p className="text-sm text-[#55665E] leading-relaxed">
                  Al abrir la ficha pública NFC aparecen al instante la fotografía, los
                  cuidados necesarios y el contacto autorizado por su familia.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterFinder}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#173F35] hover:text-[#5E8B76] transition-colors cursor-pointer"
              >
                <span>Probar ingreso «Te Encontré»</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{ duration: 0.6, delay: 0.1, ease: EASE_OUT }}
            whileHover={{ y: -5 }}
            className="group rounded-3xl overflow-hidden border border-[#E2DACB] bg-white flex flex-col"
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
                <h3 className="font-display text-xl font-semibold text-[#173F35] mb-2">
                  Privacidad cuidada en cada familia
                </h3>
                <p className="text-sm text-[#55665E] leading-relaxed">
                  Solo el propietario autenticado ve su dirección, datos veterinarios y las
                  coordenadas exactas de cada aviso registrado en HUELLITAS.
                </p>
              </div>
              <button
                type="button"
                onClick={onEnterOwner}
                className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-[#173F35] hover:text-[#5E8B76] transition-colors cursor-pointer"
              >
                <span>Ir a «Soy Dueño»</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        </div>

        {/* FEATURED CAT & OWNER STORY */}
        <motion.div
          initial={{ opacity: 0, y: 22 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.65, delay: 0.1, ease: EASE_OUT }}
          whileHover={{ y: -4 }}
          className="group mt-6 rounded-[2rem] overflow-hidden border border-[#E2DACB] bg-white grid grid-cols-1 lg:grid-cols-12 items-stretch"
        >
          <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[320px] lg:min-h-[380px] aspect-[3/2] lg:aspect-auto overflow-hidden bg-[#EFEAE0]">
            <SafeImage
              src="/src/assets/images/cat_owner_reunion_1798598278176.jpg"
              alt="Dueña sonriendo mientras abraza a su gato con collar verde oscuro y medalla identificatoria HUELLITAS en un jardín soleado"
              className="w-full h-full object-cover object-[center_28%] lg:absolute lg:inset-0 huellitas-img-kenburns group-hover:scale-105 transition-transform duration-700"
              fallbackLabel="Gatos y perros protegidos con HUELLITAS"
            />
          </div>
          <div className="lg:col-span-5 p-7 md:p-9 lg:p-10 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#5E8B76] mb-2">
              Perros y gatos · Hogar protegido
            </p>
            <h3 className="font-display text-2xl md:text-3xl font-semibold text-[#173F35] leading-tight mb-3 text-balance">
              También pensado para quienes se escapan en silencio
            </h3>
            <p className="text-sm md:text-[15px] text-[#55665E] leading-relaxed mb-6">
              Los gatos curiosos pueden alejarse de un balcón o una puerta abierta en segundos.
              Con su medalla liviana NFC y QR, cualquier vecino escanea el collar, accede a sus
              cuidados sin ver tus datos privados y te envía el punto GPS exacto para que vuelva
              a tus brazos.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onEnterOwner}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Registrar a mi gato o perro</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onEnterFinder}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#173F35] hover:text-[#5E8B76] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Tengo un código</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </motion.div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="no-print border-t border-[#E2DACB] bg-[#FAF8F4] py-10">
        <div className="max-w-7xl mx-auto px-5 md:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <button
              type="button"
              onClick={() => onNavigate('landing')}
              className="inline-flex items-center gap-2 text-[#173F35] mb-1.5 cursor-pointer"
            >
              <PawMark className="w-5 h-5" />
              <span className="font-display text-lg font-semibold">HUELLITAS</span>
            </button>
            <p className="text-xs text-[#55665E]">
              Cada huella merece volver a casa · Privacidad protegida por diseño.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#55665E]">
            <button
              type="button"
              onClick={onEnterOwner}
              className="hover:text-[#173F35] transition-colors cursor-pointer"
            >
              Soy Dueño
            </button>
            <button
              type="button"
              onClick={onEnterFinder}
              className="hover:text-[#173F35] transition-colors cursor-pointer"
            >
              Te Encontré
            </button>
            <button
              type="button"
              onClick={onOpenShare}
              className="hover:text-[#173F35] transition-colors cursor-pointer"
            >
              Compartir
            </button>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="hover:text-[#173F35] transition-colors cursor-pointer"
            >
              Administrar
            </button>
            <span>© {new Date().getFullYear()} HUELLITAS</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
