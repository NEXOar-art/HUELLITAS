import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  updateDoc,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  KeyRound,
  Lock,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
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
import { formatFullDate, sanitizePhoneForWhatsApp } from '../lib/utils';
import { AdInquiry, AdInquiryStatus, CollarCode } from '../types';
import { PawMark } from './PawMark';

interface AdminPanelProps {
  user: User | null;
  onOpenAuth: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

const PAGE_SIZE = 50;

const AD_STATUS_LABELS: Record<AdInquiryStatus, string> = {
  new: 'Nueva',
  contacted: 'Contactada',
  archived: 'Archivada',
};

export function AdminPanel({ user, onOpenAuth, onNotify }: AdminPanelProps) {
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [pinError, setPinError] = useState('');
  const [adminTab, setAdminTab] = useState<'codes' | 'ads'>('codes');

  const [usedMap, setUsedMap] = useState<Map<string, CollarCode>>(new Map());
  const [loading, setLoading] = useState(false);
  const [loadWarning, setLoadWarning] = useState('');

  const [adInquiries, setAdInquiries] = useState<AdInquiry[]>([]);
  const [loadingAds, setLoadingAds] = useState(false);
  const [adsWarning, setAdsWarning] = useState('');
  const [confirmDeleteAd, setConfirmDeleteAd] = useState<AdInquiry | null>(null);
  const [updatingAdId, setUpdatingAdId] = useState<string | null>(null);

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

  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;
    async function loadAds() {
      setLoadingAds(true);
      setAdsWarning('');
      try {
        if (!user) {
          setAdsWarning(
            'Iniciá sesión con la cuenta administradora para ver las solicitudes de publicidad.'
          );
          setAdInquiries([]);
          return;
        }
        const snap = await getDocs(
          query(collection(db, 'adInquiries'), limit(100))
        );
        const list = snap.docs.map((d) => d.data() as AdInquiry);
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        if (!cancelled) {
          setAdInquiries(list);
        }
      } catch {
        if (!cancelled) {
          setAdsWarning(
            'Para leer las propuestas de publicidad, iniciá sesión con la cuenta principal de administración.'
          );
          setAdInquiries([]);
        }
      } finally {
        if (!cancelled) setLoadingAds(false);
      }
    }
    void loadAds();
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
        qrActivated: Boolean(claim?.qrActivated),
        petCode: claim?.petCode,
      };
    });
  }, [allOfficialCodes, usedMap]);

  const usedCount = useMemo(
    () => enrichedCodes.filter((c) => c.used).length,
    [enrichedCodes]
  );

  const newAdsCount = useMemo(
    () => adInquiries.filter((a) => a.status === 'new').length,
    [adInquiries]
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

  const handleUpdateAdStatus = async (inquiry: AdInquiry, nextStatus: AdInquiryStatus) => {
    if (inquiry.status === nextStatus) return;
    setUpdatingAdId(inquiry.id);
    try {
      await updateDoc(doc(db, 'adInquiries', inquiry.id), {
        status: nextStatus,
      });
      setAdInquiries((prev) =>
        prev.map((item) =>
          item.id === inquiry.id ? { ...item, status: nextStatus } : item
        )
      );
      onNotify(
        `Solicitud de ${inquiry.businessName} marcada como «${AD_STATUS_LABELS[nextStatus]}».`,
        'success'
      );
    } catch {
      onNotify('No pudimos actualizar el estado de la solicitud.', 'warning');
    } finally {
      setUpdatingAdId(null);
    }
  };

  const handleConfirmDeleteAd = async () => {
    if (!confirmDeleteAd) return;
    const target = confirmDeleteAd;
    try {
      await deleteDoc(doc(db, 'adInquiries', target.id));
      setAdInquiries((prev) => prev.filter((item) => item.id !== target.id));
      setConfirmDeleteAd(null);
      onNotify(`Solicitud de ${target.businessName} eliminada.`, 'info');
    } catch {
      onNotify('No pudimos eliminar la solicitud.', 'warning');
    }
  };

  // Locked View
  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 md:py-24">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-[2rem] bg-white border border-[#E8D9C8] p-8 text-center"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0E6E68] text-[#FFFBF6] flex items-center justify-center mb-5">
            <Lock className="w-6 h-6" />
          </div>
          <p className="text-xs font-medium text-[#14857C] mb-1">HUELLITAS · Área restringida</p>
          <h1 className="font-display text-2xl font-semibold text-[#0E6E68] mb-6">
            Panel de administración
          </h1>

          <form onSubmit={handleUnlock} className="space-y-3 text-left">
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#63564E] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                className="w-full h-12 pl-11 pr-4 rounded-2xl border border-[#DCC7B0] bg-[#FFFBF6] font-mono text-sm tracking-widest text-[#0E6E68] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
              />
            </div>
            {pinError && <p className="text-xs text-[#B33628]">{pinError}</p>}
            <button
              type="submit"
              className="w-full h-12 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] transition-colors cursor-pointer"
            >
              Desbloquear panel
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-8 md:py-12 pb-24">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#14857C] mb-1">
            <PawMark className="w-4 h-4" />
            <span>HUELLITAS · Panel de administración</span>
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68]">
            {adminTab === 'codes' ? '5.000 códigos de collar' : 'Solicitudes de publicidad'}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={loading || loadingAds}
            onClick={() => setRefreshTick((t) => t + 1)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] disabled:opacity-55 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || loadingAds ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
          {adminTab === 'codes' && (
            <>
              <button
                type="button"
                onClick={() => exportCodesToCsv(enrichedCodes)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#E0F4F1] text-[#0E6E68] text-xs font-medium hover:bg-[#BCE6DF] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar 5.000 (CSV)</span>
              </button>
              <button
                type="button"
                onClick={() => exportCodesToCsv(enrichedCodes.filter((c) => !c.used))}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Solo disponibles</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setUnlocked(false)}
            className="px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-xs text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
          >
            Bloquear
          </button>
        </div>
      </div>

      {/* Admin Tab Switcher */}
      <div className="flex items-center gap-1 p-1.5 rounded-2xl bg-[#F8EFE4] border border-[#E8D9C8] w-fit mb-7">
        <button
          type="button"
          onClick={() => setAdminTab('codes')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            adminTab === 'codes'
              ? 'bg-white text-[#0E6E68] shadow-sm'
              : 'text-[#63564E] hover:text-[#0E6E68]'
          }`}
        >
          5.000 códigos de collar
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('ads')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            adminTab === 'ads'
              ? 'bg-white text-[#0E6E68] shadow-sm'
              : 'text-[#63564E] hover:text-[#0E6E68]'
          }`}
        >
          <Megaphone className="w-3.5 h-3.5 text-[#D44A3A]" />
          <span>
            Publicidad{newAdsCount > 0 ? ` (${newAdsCount})` : ''}
          </span>
        </button>
      </div>

      {adminTab === 'codes' ? (
        <>
          {loadWarning && (
            <div className="mb-6 rounded-2xl border border-[#F4B8AE] bg-[#FFF0EC] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8F2C20]">
              <span>{loadWarning}</span>
              {!user && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3 py-1.5 rounded-lg bg-[#0E6E68] text-white font-medium cursor-pointer"
                >
                  Iniciar sesión
                </button>
              )}
            </div>
          )}

          {/* Next Recommended Code Highlight */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-8">
            <div className="lg:col-span-7 rounded-3xl bg-[#0E6E68] text-[#FFFBF6] p-6 md:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div>
                <p className="text-xs text-[#BCE6DF] mb-1">
                  Próximo código disponible para usar (sin repetir)
                </p>
                <p className="font-mono text-3xl md:text-4xl font-semibold tracking-wider tabular-nums">
                  {nextAvailable ? nextAvailable.code : 'Sin disponibles'}
                </p>
                {nextAvailable && (
                  <p className="text-xs text-[#FFFBF6]/75 mt-1.5">
                    Serie #{String(nextAvailable.serial).padStart(4, '0')} de {TOTAL_OFFICIAL_CODES}
                  </p>
                )}
              </div>
              {nextAvailable && (
                <button
                  type="button"
                  onClick={() => void handleCopy(nextAvailable.code)}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#FFFBF6] text-[#0E6E68] text-sm font-medium hover:bg-[#F8EFE4] shrink-0 cursor-pointer"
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
              <div className="rounded-3xl bg-white border border-[#E8D9C8] p-5 flex flex-col justify-between">
                <span className="text-xs text-[#63564E]">Total</span>
                <span className="font-display text-2xl font-semibold text-[#0E6E68] tabular-nums">
                  {TOTAL_OFFICIAL_CODES}
                </span>
              </div>
              <div className="rounded-3xl bg-white border border-[#E8D9C8] p-5 flex flex-col justify-between">
                <span className="text-xs text-[#63564E]">Disponibles</span>
                <span className="font-display text-2xl font-semibold text-[#14857C] tabular-nums">
                  {TOTAL_OFFICIAL_CODES - usedCount}
                </span>
              </div>
              <div className="rounded-3xl bg-white border border-[#E8D9C8] p-5 flex flex-col justify-between">
                <span className="text-xs text-[#63564E]">Usados</span>
                <span className="font-display text-2xl font-semibold text-[#D44A3A] tabular-nums">
                  {usedCount}
                </span>
              </div>
            </div>
          </div>

          {/* Filters & Search */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F8EFE4] border border-[#E8D9C8] w-fit">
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
                      ? 'bg-white text-[#0E6E68] shadow-sm'
                      : 'text-[#63564E] hover:text-[#0E6E68]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-[#63564E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setPage(0);
                }}
                placeholder="Buscar código o número de serie..."
                className="w-full h-10 pl-10 pr-4 rounded-xl border border-[#DCC7B0] bg-white text-xs text-[#0E6E68] focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
              />
            </div>
          </div>

          {/* Codes Table */}
          <div className="rounded-3xl bg-white border border-[#E8D9C8] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FFFBF6] border-b border-[#E8D9C8] text-[11px] font-semibold text-[#63564E]">
                    <th className="py-3.5 px-5">Serie</th>
                    <th className="py-3.5 px-5">Código alfanumérico</th>
                    <th className="py-3.5 px-5">Estado</th>
                    <th className="py-3.5 px-5">Privacidad</th>
                    <th className="py-3.5 px-5 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F8EFE4] text-sm">
                  {loading ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-[#63564E]">
                        Sincronizando códigos usados con Firestore...
                      </td>
                    </tr>
                  ) : pageItems.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-xs text-[#63564E]">
                        No se encontraron códigos con ese filtro.
                      </td>
                    </tr>
                  ) : (
                    pageItems.map((entry) => (
                      <tr key={entry.code} className="hover:bg-[#FFFBF6]/70 transition-colors">
                        <td className="py-3 px-5 font-mono text-xs text-[#63564E] tabular-nums">
                          #{String(entry.serial).padStart(4, '0')}
                        </td>
                        <td className="py-3 px-5 font-mono text-sm font-semibold text-[#0E6E68] tabular-nums">
                          {entry.code}
                        </td>
                        <td className="py-3 px-5 text-xs font-medium">
                          {entry.used ? (
                            <span className="text-[#D44A3A]">Usado</span>
                          ) : (
                            <span className="text-[#14857C]">Disponible</span>
                          )}
                        </td>
                        <td className="py-3 px-5 text-xs text-[#63564E]">
                          {entry.used
                            ? entry.qrActivated
                              ? 'QR activado (descarga solo dueño)'
                              : 'Asignado (QR pendiente)'
                            : 'Libre (QR preestablecido)'}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <button
                            type="button"
                            onClick={() => void handleCopy(entry.code)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E0F4F1] text-[#0E6E68] text-xs font-medium hover:bg-[#BCE6DF] cursor-pointer"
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
            <div className="px-5 py-3.5 bg-[#FFFBF6] border-t border-[#E8D9C8] flex items-center justify-between gap-4 text-xs text-[#63564E]">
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
                  className="p-2 rounded-lg border border-[#E8D9C8] bg-white disabled:opacity-40 cursor-pointer"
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
                  className="p-2 rounded-lg border border-[#E8D9C8] bg-white disabled:opacity-40 cursor-pointer"
                  aria-label="Página siguiente"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-2 text-xs text-[#63564E]">
            <ShieldCheck className="w-4 h-4 text-[#14857C]" />
            <span>
              Cada vez que un propietario guarda una mascota con uno de estos códigos, el inventario
              se marca automáticamente como «Usado» para evitar duplicados.
            </span>
          </div>
        </>
      ) : (
        <div className="space-y-5">
          {adsWarning && (
            <div className="rounded-2xl border border-[#F4B8AE] bg-[#FFF0EC] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8F2C20]">
              <span>{adsWarning}</span>
              {!user && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3 py-1.5 rounded-lg bg-[#0E6E68] text-white font-medium cursor-pointer"
                >
                  Iniciar sesión
                </button>
              )}
            </div>
          )}

          {loadingAds ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-44 rounded-3xl bg-[#F8EFE4]/70 border border-[#E8D9C8] animate-pulse"
                />
              ))}
            </div>
          ) : adInquiries.length === 0 ? (
            <div className="rounded-3xl bg-white border border-[#E8D9C8] p-10 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FFF0EC] text-[#D44A3A] flex items-center justify-center mb-3">
                <Megaphone className="w-6 h-6" />
              </div>
              <h2 className="font-display text-xl font-semibold text-[#0E6E68] mb-1">
                Todavía no hay solicitudes de publicidad
              </h2>
              <p className="text-xs text-[#63564E] max-w-md mx-auto">
                Cuando un comercio complete el formulario «Publicitá tu local», sus datos y su idea
                aparecerán aquí.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {adInquiries.map((inquiry) => {
                const wa = sanitizePhoneForWhatsApp(inquiry.whatsapp);
                return (
                  <article
                    key={inquiry.id}
                    className="rounded-3xl bg-white border border-[#E8D9C8] p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-[#63564E] mb-0.5">
                            {formatFullDate(inquiry.createdAt)}
                          </p>
                          <h3 className="font-display text-xl font-semibold text-[#0E6E68] break-words">
                            {inquiry.businessName}
                          </h3>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                            inquiry.status === 'new'
                              ? 'bg-[#FFF0EC] text-[#B33628]'
                              : inquiry.status === 'contacted'
                              ? 'bg-[#E0F4F1] text-[#0E6E68]'
                              : 'bg-[#F8EFE4] text-[#63564E]'
                          }`}
                        >
                          {AD_STATUS_LABELS[inquiry.status]}
                        </span>
                      </div>

                      <div className="rounded-2xl bg-[#FFFBF6] border border-[#F8EFE4] p-3.5 text-sm text-[#26201D] leading-relaxed whitespace-pre-wrap break-words">
                        {inquiry.idea}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono text-[#0E6E68] font-medium">
                          {inquiry.whatsapp}
                        </span>
                        {wa && (
                          <a
                            href={`https://wa.me/${wa}?text=${encodeURIComponent(
                              `¡Hola ${inquiry.businessName}! Recibimos tu propuesta para publicitar en HUELLITAS.`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Escribir por WhatsApp</span>
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#F8EFE4] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        {(['new', 'contacted', 'archived'] as AdInquiryStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={updatingAdId === inquiry.id}
                            onClick={() => void handleUpdateAdStatus(inquiry, st)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                              inquiry.status === st
                                ? 'bg-[#0E6E68] text-[#FFFBF6]'
                                : 'bg-[#F8EFE4] text-[#63564E] hover:text-[#0E6E68]'
                            }`}
                          >
                            {AD_STATUS_LABELS[st]}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAd(inquiry)}
                        aria-label={`Eliminar solicitud de ${inquiry.businessName}`}
                        className="p-2 rounded-lg text-[#63564E] hover:bg-[#FFF0EC] hover:text-[#B33628] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* In-app Delete Confirmation Modal for Ad Inquiry */}
      <AnimatePresence>
        {confirmDeleteAd && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            onClick={() => setConfirmDeleteAd(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 shadow-xl"
            >
              <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2">
                Eliminar solicitud
              </h3>
              <p className="text-sm text-[#63564E] leading-relaxed mb-6">
                Se eliminará la propuesta de publicidad de{' '}
                <strong>{confirmDeleteAd.businessName}</strong>. Esta acción no se puede deshacer.
              </p>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAd(null)}
                  className="px-4 py-2 rounded-xl border border-[#E8D9C8] bg-white text-sm text-[#63564E] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDeleteAd()}
                  className="px-4 py-2 rounded-xl bg-[#B33628] text-white text-sm font-medium hover:bg-[#7C2D12] cursor-pointer"
                >
                  Eliminar
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
