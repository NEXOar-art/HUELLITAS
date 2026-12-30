import { User } from 'firebase/auth';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ADMIN_ACCESS_PIN,
  exportCodesToCsv,
  findNextAvailableCode,
  getOfficialCodes,
  TOTAL_OFFICIAL_CODES,
} from '../lib/codes';
import { db } from '../lib/firebase';
import { CollarCode } from '../types';
import { PawMark } from './PawMark';

interface AdminPanelProps {
  user: User | null;
  onOpenAuth: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

const PAGE_SIZE = 50;

export function AdminPanel({ user, onOpenAuth, onNotify }: AdminPanelProps) {
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pinError, setPinError] = useState('');

  const [usedMap, setUsedMap] = useState<Map<string, CollarCode>>(new Map());
  const [loading, setLoading] = useState(false);
  const [loadWarning, setLoadWarning] = useState('');

  const [filter, setFilter] = useState<'all' | 'available' | 'used'>('all');
  const [searchText, setSearchText] = useState('');
  const [page, setPage] = useState(0);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const allOfficialCodes = useMemo(() => getOfficialCodes(), []);

  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;
    async function loadUsedCodes() {
      setLoading(true);
      setLoadWarning('');
      try {
        if (!user) {
          setLoadWarning(
            'Iniciá sesión con la cuenta administradora para sincronizar qué códigos ya están usados en la base de datos.'
          );
          return;
        }
        const codesSnap = await getDocs(
          query(collection(db, 'collarCodes'), limit(5000))
        );
        const nextUsed = new Map<string, CollarCode>();
        codesSnap.docs.forEach((d) => {
          const data = d.data() as CollarCode;
          nextUsed.set(data.code, data);
        });

        if (!cancelled) {
          setUsedMap(nextUsed);
        }
      } catch {
        if (!cancelled) {
          setLoadWarning(
            'Para consultar todos los códigos ocupados en la nube, iniciá sesión con la cuenta principal de administración.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadUsedCodes();
    return () => {
      cancelled = true;
    };
  }, [unlocked, user, refreshTick]);

  const usedOfficialSet = useMemo(() => {
    const s = new Set<string>();
    usedMap.forEach((_v, key) => s.add(key));
    return s;
  }, [usedMap]);

  const nextAvailable = useMemo(
    () => findNextAvailableCode(usedOfficialSet),
    [usedOfficialSet]
  );

  const enrichedCodes = useMemo(() => {
    return allOfficialCodes.map((entry) => {
      const claim = usedMap.get(entry.code);
      return {
        serial: entry.serial,
        code: entry.code,
        used: Boolean(claim),
        petCode: claim?.petCode,
      };
    });
  }, [allOfficialCodes, usedMap]);

  const usedCount = useMemo(
    () => enrichedCodes.filter((c) => c.used).length,
    [enrichedCodes]
  );

  const filtered = useMemo(() => {
    const q = searchText.trim().toUpperCase();
    return enrichedCodes.filter((c) => {
      if (filter === 'available' && c.used) return false;
      if (filter === 'used' && !c.used) return false;
      if (!q) return true;
      return (
        c.code.includes(q) ||
        String(c.serial).padStart(4, '0').includes(q)
      );
    });
  }, [enrichedCodes, filter, searchText]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const handleUnlock = (e: FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === ADMIN_ACCESS_PIN) {
      setUnlocked(true);
      setPinError('');
      setPinInput('');
      onNotify('Acceso de administrador concedido.', 'success');
    } else {
      setPinError('Clave privada incorrecta.');
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      onNotify(`Código ${code} copiado.`, 'success');
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      onNotify(`Código: ${code}`, 'info');
    }
  };

  // Locked View
  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 md:py-24">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-[2rem] bg-white border border-[#E2DACB] p-8 text-center"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#173F35] text-[#FAF8F4] flex items-center justify-center mb-5">
            <Lock className="w-6 h-6" />
          </div>
          <p className="text-xs font-medium text-[#5E8B76] mb-1">HUELLITAS · Área restringida</p>
          <h1 className="font-display text-2xl font-semibold text-[#173F35] mb-2">
            Panel de administración
          </h1>
          <p className="text-sm text-[#55665E] leading-relaxed mb-6">
            Ingresá la clave privada para ver los 5.000 códigos alfanuméricos preestablecidos,
            cuáles ya fueron usados y cuál usar en el próximo collar.
          </p>

          <form onSubmit={handleUnlock} className="space-y-3 text-left">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#55665E] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="password"
                inputMode="numeric"
                maxLength={12}
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  if (pinError) setPinError('');
                }}
                placeholder="Clave privada"
                aria-label="Clave privada de administrador"
                className="w-full h-12 pl-11 pr-4 rounded-2xl border border-[#D4CBB9] bg-[#FAF8F4] font-mono text-sm tracking-widest text-[#173F35] focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
              />
            </div>
            {pinError && <p className="text-xs text-[#9A3412]">{pinError}</p>}
            <button
              type="submit"
              className="w-full h-12 rounded-2xl bg-[#173F35] text-[#FAF8F4] text-sm font-medium hover:bg-[#102E26] transition-colors cursor-pointer"
            >
              Desbloquear códigos
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-8 md:py-12 pb-24">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5E8B76] mb-1">
            <PawMark className="w-4 h-4" />
            <span>HUELLITAS · Administración de inventario</span>
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#173F35]">
            5.000 códigos de collar
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E2DACB] bg-white text-[#173F35] text-xs font-medium hover:bg-[#EFEAE0] disabled:opacity-55 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          <button
            type="button"
            onClick={() => exportCodesToCsv(enrichedCodes)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E3ECE6] text-[#173F35] text-xs font-medium hover:bg-[#D5E3DA] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar 5.000 (CSV)</span>
          </button>
          <button
            type="button"
            onClick={() => exportCodesToCsv(enrichedCodes.filter((c) => !c.used))}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E2DACB] bg-white text-[#173F35] text-xs font-medium hover:bg-[#EFEAE0] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Solo disponibles</span>
          </button>
          <button
            type="button"
            onClick={() => setUnlocked(false)}
            className="px-4 py-2.5 rounded-xl border border-[#E2DACB] bg-white text-xs text-[#55665E] hover:text-[#173F35] cursor-pointer"
          >
            Bloquear
          </button>
        </div>
      </div>

      {loadWarning && (
        <div className="mb-6 rounded-2xl border border-[#E7C28D] bg-[#FEF3E2] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#7C3508]">
          <span>{loadWarning}</span>
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-lg bg-[#173F35] text-white font-medium cursor-pointer"
            >
              Iniciar sesión
            </button>
          )}
        </div>
      )}

      {/* Next Recommended Code Highlight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-8">
        <div className="lg:col-span-7 rounded-3xl bg-[#173F35] text-[#FAF8F4] p-6 md:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <p className="text-xs text-[#D5E3DA] mb-1">
              Próximo código disponible para usar (sin repetir)
            </p>
            <p className="font-mono text-3xl md:text-4xl font-semibold tracking-wider tabular-nums">
              {nextAvailable ? nextAvailable.code : 'Sin disponibles'}
            </p>
            {nextAvailable && (
              <p className="text-xs text-[#FAF8F4]/75 mt-1.5">
                Serie #{String(nextAvailable.serial).padStart(4, '0')} de {TOTAL_OFFICIAL_CODES}
              </p>
            )}
          </div>
          {nextAvailable && (
            <button
              type="button"
              onClick={() => void handleCopy(nextAvailable.code)}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#FAF8F4] text-[#173F35] text-sm font-medium hover:bg-[#EFEAE0] shrink-0 cursor-pointer"
            >
              {copiedCode === nextAvailable.code ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              <span>
                {copiedCode === nextAvailable.code ? 'Copiado' : 'Copiar próximo'}
              </span>
            </button>
          )}
        </div>

        <div className="lg:col-span-5 grid grid-cols-3 gap-3">
          <div className="rounded-3xl bg-white border border-[#E2DACB] p-5 flex flex-col justify-between">
            <span className="text-xs text-[#55665E]">Total</span>
            <span className="font-display text-2xl font-semibold text-[#173F35] tabular-nums">
              {TOTAL_OFFICIAL_CODES}
            </span>
          </div>
          <div className="rounded-3xl bg-white border border-[#E2DACB] p-5 flex flex-col justify-between">
            <span className="text-xs text-[#55665E]">Disponibles</span>
            <span className="font-display text-2xl font-semibold text-[#5E8B76] tabular-nums">
              {TOTAL_OFFICIAL_CODES - usedCount}
            </span>
          </div>
          <div className="rounded-3xl bg-white border border-[#E2DACB] p-5 flex flex-col justify-between">
            <span className="text-xs text-[#55665E]">Usados</span>
            <span className="font-display text-2xl font-semibold text-[#B45309] tabular-nums">
              {usedCount}
            </span>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EFEAE0] border border-[#E2DACB] w-fit">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'available', label: 'Disponibles' },
              { id: 'used', label: 'Usados' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                setPage(0);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                filter === item.id
                  ? 'bg-white text-[#173F35] shadow-sm'
                  : 'text-[#55665E] hover:text-[#173F35]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-[#55665E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              setPage(0);
            }}
            placeholder="Buscar código o número de serie..."
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-[#D4CBB9] bg-white text-xs text-[#173F35] focus:outline-none focus:ring-2 focus:ring-[#173F35]/20"
          />
        </div>
      </div>

      {/* Codes Table */}
      <div className="rounded-3xl bg-white border border-[#E2DACB] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF8F4] border-b border-[#E2DACB] text-[11px] font-semibold text-[#55665E]">
                <th className="py-3.5 px-5">Serie</th>
                <th className="py-3.5 px-5">Código alfanumérico</th>
                <th className="py-3.5 px-5">Estado</th>
                <th className="py-3.5 px-5">Privacidad</th>
                <th className="py-3.5 px-5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEAE0] text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#55665E]">
                    Sincronizando códigos usados con Firestore...
                  </td>
                </tr>
              ) : pageItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-[#55665E]">
                    No se encontraron códigos con ese filtro.
                  </td>
                </tr>
              ) : (
                pageItems.map((entry) => (
                  <tr key={entry.code} className="hover:bg-[#FAF8F4]/70 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs text-[#55665E] tabular-nums">
                      #{String(entry.serial).padStart(4, '0')}
                    </td>
                    <td className="py-3 px-5 font-mono text-sm font-semibold text-[#173F35] tabular-nums">
                      {entry.code}
                    </td>
                    <td className="py-3 px-5 text-xs font-medium">
                      {entry.used ? (
                        <span className="text-[#B45309]">Usado</span>
                      ) : (
                        <span className="text-[#5E8B76]">Disponible</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-xs text-[#55665E]">
                      {entry.used ? 'Asignado (datos privados)' : 'Libre'}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => void handleCopy(entry.code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E3ECE6] text-[#173F35] text-xs font-medium hover:bg-[#D5E3DA] cursor-pointer"
                      >
                        {copiedCode === entry.code ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedCode === entry.code ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-5 py-3.5 bg-[#FAF8F4] border-t border-[#E2DACB] flex items-center justify-between gap-4 text-xs text-[#55665E]">
          <span className="tabular-nums">
            {filtered.length === 0
              ? 'Mostrando 0 de 0'
              : `Mostrando ${safePage * PAGE_SIZE + 1}–${Math.min(
                  (safePage + 1) * PAGE_SIZE,
                  filtered.length
                )} de ${filtered.length}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="p-2 rounded-lg border border-[#E2DACB] bg-white disabled:opacity-40 cursor-pointer"
              aria-label="Página anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono tabular-nums">
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="p-2 rounded-lg border border-[#E2DACB] bg-white disabled:opacity-40 cursor-pointer"
              aria-label="Página siguiente"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2 text-xs text-[#55665E]">
        <ShieldCheck className="w-4 h-4 text-[#5E8B76]" />
        <span>
          Cada vez que un propietario guarda una mascota con uno de estos códigos, el inventario
          se marca automáticamente como «Usado» para evitar duplicados.
        </span>
      </div>
    </div>
  );
}
