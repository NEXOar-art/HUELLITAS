import { Check, Copy, HeartHandshake } from 'lucide-react';
import { useState } from 'react';

interface MembershipCardProps {
  onNotify?: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
  compact?: boolean;
  variant?: 'private' | 'public';
}

export const MEMBERSHIP_AMOUNT = '$ 5.000';
export const MEMBERSHIP_ALIAS = 'luciaveronicag';
export const MEMBERSHIP_CVU = '0000003100020253501840';

export function MembershipCard({
  onNotify,
  compact = false,
  variant = 'private',
}: MembershipCardProps) {
  const [copiedField, setCopiedField] = useState<'alias' | 'cvu' | null>(null);

  const handleCopy = async (field: 'alias' | 'cvu', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      onNotify?.(
        field === 'alias'
          ? `Alias ${value} copiado al portapapeles.`
          : `CVU ${value} copiado al portapapeles.`,
        'success'
      );
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      onNotify?.(`${field === 'alias' ? 'Alias' : 'CVU'}: ${value}`, 'info');
    }
  };

  return (
    <div
      className={`rounded-2xl border border-[#F2C14E]/70 bg-gradient-to-br from-[#FFF8E8] via-[#FFFBF6] to-[#E0F4F1]/55 ${
        compact ? 'p-4 space-y-3' : 'p-5 md:p-6 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FFF0EC] border border-[#F4B8AE] text-[#D44A3A] flex items-center justify-center shrink-0">
            <HeartHandshake className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[11px] font-semibold text-[#D44A3A]">
              {variant === 'public'
                ? 'Aporte voluntario · Proyecto comunitario abierto'
                : 'Crear tu ficha y bajar tu QR es gratis · Aporte voluntario'}
            </p>
            <h4 className="font-display text-base md:text-lg font-semibold text-[#0E6E68] leading-snug">
              Donación comunitaria para la red de búsqueda
            </h4>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="font-display text-lg md:text-xl font-bold text-[#0E6E68] tabular-nums leading-none">
            {MEMBERSHIP_AMOUNT}
          </p>
          <p className="text-[10px] text-[#63564E] mt-0.5">aporte sugerido</p>
        </div>
      </div>

      <p className="text-xs text-[#63564E] leading-relaxed">
        Usar HUELLITAS y descargar el QR para tu propio collar es{' '}
        <strong>100% gratis</strong>. Si querés apoyar este proyecto tecnológico dedicado a la
        búsqueda de todo tipo de mascotas (perros, gatos, loritos, tortugas, conejos y más), podés
        realizar una donación voluntaria de <strong>{MEMBERSHIP_AMOUNT}</strong>.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="rounded-xl bg-white border border-[#E8D9C8] px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-[#63564E]">Alias</p>
            <p className="font-mono text-xs font-bold text-[#0E6E68] truncate">
              {MEMBERSHIP_ALIAS}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy('alias', MEMBERSHIP_ALIAS)}
            className="h-8 px-2.5 rounded-lg bg-[#E0F4F1] text-[#0E6E68] hover:bg-[#BCE6DF] transition-colors inline-flex items-center gap-1 text-[11px] font-medium shrink-0 cursor-pointer"
            aria-label="Copiar alias"
          >
            {copiedField === 'alias' ? (
              <Check className="w-3 h-3" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedField === 'alias' ? 'Copiado' : 'Copiar'}</span>
          </button>
        </div>

        <div className="rounded-xl bg-white border border-[#E8D9C8] px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-[#63564E]">CVU</p>
            <p className="font-mono text-[11px] font-bold text-[#0E6E68] tabular-nums truncate">
              {MEMBERSHIP_CVU}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy('cvu', MEMBERSHIP_CVU)}
            className="h-8 px-2.5 rounded-lg bg-[#E0F4F1] text-[#0E6E68] hover:bg-[#BCE6DF] transition-colors inline-flex items-center gap-1 text-[11px] font-medium shrink-0 cursor-pointer"
            aria-label="Copiar CVU"
          >
            {copiedField === 'cvu' ? (
              <Check className="w-3 h-3" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedField === 'cvu' ? 'Copiado' : 'Copiar'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
