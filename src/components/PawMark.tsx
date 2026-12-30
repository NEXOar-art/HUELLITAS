import { motion } from 'framer-motion';

interface PawMarkProps {
  className?: string;
}

export function PawMark({ className = 'w-6 h-6' }: PawMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <ellipse cx="32" cy="40" rx="13" ry="11" />
      <ellipse cx="16.5" cy="25" rx="5.6" ry="7.4" transform="rotate(-24 16.5 25)" />
      <ellipse cx="26.5" cy="16" rx="5.2" ry="7.6" transform="rotate(-8 26.5 16)" />
      <ellipse cx="37.5" cy="16" rx="5.2" ry="7.6" transform="rotate(8 37.5 16)" />
      <ellipse cx="47.5" cy="25" rx="5.6" ry="7.4" transform="rotate(24 47.5 25)" />
    </svg>
  );
}

const AMBIENT_PAWS = [
  { x: '6%', y: '14%', rotate: -18, size: 32, delay: 0 },
  { x: '13%', y: '28%', rotate: 14, size: 26, delay: 0.7 },
  { x: '88%', y: '20%', rotate: 22, size: 36, delay: 0.3 },
  { x: '93%', y: '44%', rotate: -12, size: 24, delay: 1.1 },
  { x: '8%', y: '72%', rotate: 24, size: 28, delay: 0.5 },
  { x: '84%', y: '78%', rotate: -22, size: 30, delay: 0.9 },
];

export function AmbientPawTrail() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {AMBIENT_PAWS.map((paw, idx) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, scale: 0.8, y: 12 }}
          animate={{
            opacity: [0.04, 0.085, 0.04],
            y: [0, -10, 0],
            rotate: [paw.rotate, paw.rotate + 6, paw.rotate],
          }}
          transition={{
            duration: 7 + idx * 0.9,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: paw.delay,
          }}
          style={{ left: paw.x, top: paw.y }}
          className="absolute text-[#0E6E68]"
        >
          <PawMark className={paw.size > 30 ? 'w-9 h-9' : 'w-6 h-6'} />
        </motion.div>
      ))}
    </div>
  );
}

export function ReunionPawBurst({ active }: { active: boolean }) {
  if (!active) return null;
  const particles = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    const dist = 120 + (i % 3) * 65;
    return {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist - 40,
      rot: (i % 2 === 0 ? 1 : -1) * (40 + i * 12),
      delay: (i % 4) * 0.06,
      color: i % 3 === 0 ? '#0E6E68' : i % 3 === 1 ? '#14857C' : '#C98A4B',
    };
  });

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center overflow-hidden"
    >
      {particles.map((p, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 1, x: 0, y: 0, scale: 0.4, rotate: 0 }}
          animate={{ opacity: 0, x: p.x, y: p.y, scale: 1.25, rotate: p.rot }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: p.delay }}
          style={{ color: p.color }}
          className="absolute"
        >
          <PawMark className="w-8 h-8" />
        </motion.div>
      ))}
    </div>
  );
}
