import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Cat,
  Clock,
  Dog,
  Edit3,
  HeartPulse,
  Plus,
  Printer,
  Scale,
  Search,
  Sparkles,
  Stethoscope,
  Syringe,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampString, generateId } from '../lib/utils';
import {
  FIELD_LIMITS,
  MEDICAL_CATEGORY_LABELS,
  MEDICAL_DATE_REGEX,
  MEDICAL_QUICK_PRESETS,
  MEDICAL_TIME_REGEX,
  MedicalCategory,
  MedicalRecord,
  Pet,
  PetPrivate,
  SIZE_LABELS,
  SPECIES_LABELS,
} from '../types';
import { PawMark } from './PawMark';
import { SafeImage } from './SafeImage';

interface MedicalHistoryPanelProps {
  uid: string;
  emailVerified: boolean;
  pets: Pet[];
  petPrivates: Record<string, PetPrivate>;
  selectedPetCode: string | null;
  onSelectPetCode: (petCode: string) => void;
  onRegisterPet: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCurrentTimeHHMM(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function formatLongSpanishDate(isoDate: string): string {
  if (!isoDate || !MEDICAL_DATE_REGEX.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('es-AR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dt);
}

function getDaysUntil(isoDate: string): number | null {
  if (!isoDate || !MEDICAL_DATE_REGEX.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / 86400000);
}

function getCategoryStyle(category: MedicalCategory): string {
  switch (category) {
    case 'vacunacion':
      return 'bg-[#E0F4F1] text-[#0E6E68] border-[#9FD5CC]';
    case 'urgencia':
    case 'cirugia':
      return 'bg-[#FFF0EC] text-[#B33628] border-[#F4B8AE]';
    case 'desparasitacion':
    case 'medicacion':
      return 'bg-[#FEF9E2] text-[#9A6207] border-[#F2D57E]';
    case 'estudio':
      return 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]';
    default:
      return 'bg-[#F8EFE4] text-[#63564E] border-[#E8D9C8]';
  }
}

export function MedicalHistoryPanel({
  uid,
  emailVerified,
  pets,
  petPrivates,
  selectedPetCode,
  onSelectPetCode,
  onRegisterPet,
  onNotify,
}: MedicalHistoryPanelProps) {
  const activePet = useMemo(() => {
    if (pets.length === 0) return null;
    return pets.find((p) => p.petCode === selectedPetCode) || pets[0];
  }, [pets, selectedPetCode]);

  const activePetPrivate = activePet ? petPrivates[activePet.petCode] || null : null;

  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MedicalCategory>('all');

  // Form modal/drawer state
  const [formOpen, setFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<MedicalRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<MedicalRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [category, setCategory] = useState<MedicalCategory>('consulta');
  const [title, setTitle] = useState('');
  const [visitDate, setVisitDate] = useState(getTodayIsoDate());
  const [visitTime, setVisitTime] = useState(getCurrentTimeHHMM());
  const [vetClinic, setVetClinic] = useState('');
  const [professionalName, setProfessionalName] = useState('');
  const [professionalLicense, setProfessionalLicense] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [treatment, setTreatment] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [nextVisitDate, setNextVisitDate] = useState('');
  const [costArs, setCostArs] = useState('');
  const [notes, setNotes] = useState('');

  // Keep parent selectedPetCode in sync when pets load
  useEffect(() => {
    if (activePet && activePet.petCode !== selectedPetCode) {
      onSelectPetCode(activePet.petCode);
    }
  }, [activePet, selectedPetCode, onSelectPetCode]);

  const activeCode = activePet?.petCode || '';

  // Subscribe to selected pet's medical history (strictly owner-scoped)
  useEffect(() => {
    if (!uid || !activeCode) {
      setRecords([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const q = query(
      collection(db, 'pets', activeCode, 'medicalRecords'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MedicalRecord);
        list.sort((a, b) => {
          const ka = `${a.visitDate}T${a.visitTime}`;
          const kb = `${b.visitDate}T${b.visitTime}`;
          return kb.localeCompare(ka);
        });
        setRecords(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        try {
          handleFirestoreError(err, OperationType.LIST, `pets/${activeCode}/medicalRecords`);
        } catch {
          onNotify('No pudimos cargar el historial médico en este momento.', 'warning');
        }
      }
    );
    return unsub;
  }, [uid, activeCode, onNotify]);

  const openNewForm = (preset?: {
    category: MedicalCategory;
    title: string;
    treatmentHint: string;
  }) => {
    setEditingRecord(null);
    setCategory(preset?.category || 'consulta');
    setTitle(preset?.title || '');
    setVisitDate(getTodayIsoDate());
    setVisitTime(getCurrentTimeHHMM());
    setVetClinic(activePetPrivate?.vetName || '');
    setProfessionalName('');
    setProfessionalLicense('');
    setDiagnosis('');
    setTreatment(preset?.treatmentHint || '');
    const latestWeight = records.find((r) => r.weightKg > 0)?.weightKg;
    setWeightKg(latestWeight ? String(latestWeight) : '');
    setNextVisitDate('');
    setCostArs('');
    setNotes('');
    setFormOpen(true);
  };

  const openEditForm = (rec: MedicalRecord) => {
    setEditingRecord(rec);
    setCategory(rec.category);
    setTitle(rec.title);
    setVisitDate(rec.visitDate);
    setVisitTime(rec.visitTime);
    setVetClinic(rec.vetClinic);
    setProfessionalName(rec.professionalName);
    setProfessionalLicense(rec.professionalLicense);
    setDiagnosis(rec.diagnosis);
    setTreatment(rec.treatment);
    setWeightKg(rec.weightKg > 0 ? String(rec.weightKg) : '');
    setNextVisitDate(rec.nextVisitDate);
    setCostArs(rec.costArs > 0 ? String(rec.costArs) : '');
    setNotes(rec.notes);
    setFormOpen(true);
  };

  const handleSaveRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!activePet) return;
    if (!emailVerified) {
      onNotify(
        'Confirmá tu correo electrónico primero para guardar registros en el historial médico.',
        'warning'
      );
      return;
    }

    const cleanTitle = clampString(title, FIELD_LIMITS.medTitle);
    const cleanClinic = clampString(vetClinic, FIELD_LIMITS.medVetClinic);
    const cleanProf = clampString(professionalName, FIELD_LIMITS.medProfessionalName);
    const cleanDate = visitDate.trim();
    const cleanTime = visitTime.trim();
    const cleanNext = nextVisitDate.trim();

    if (!cleanTitle) {
      onNotify('Indicá el motivo, vacuna o procedimiento realizado.', 'warning');
      return;
    }
    if (!MEDICAL_DATE_REGEX.test(cleanDate)) {
      onNotify('Seleccioná una fecha válida (día, mes y año).', 'warning');
      return;
    }
    if (!MEDICAL_TIME_REGEX.test(cleanTime)) {
      onNotify('Indicá una hora válida (formato HH:mm).', 'warning');
      return;
    }
    if (!cleanClinic) {
      onNotify('Completá el nombre de la veterinaria o clínica.', 'warning');
      return;
    }
    if (!cleanProf) {
      onNotify('Indicá el nombre del profesional o veterinario que atendió.', 'warning');
      return;
    }
    if (cleanNext && !MEDICAL_DATE_REGEX.test(cleanNext)) {
      onNotify('La fecha del próximo control no es válida.', 'warning');
      return;
    }

    const parsedWeight = Number(weightKg.replace(',', '.'));
    const safeWeight =
      Number.isFinite(parsedWeight) && parsedWeight > 0 && parsedWeight <= 200
        ? Number(parsedWeight.toFixed(2))
        : 0;

    const parsedCost = Number(costArs.replace(',', '.'));
    const safeCost =
      Number.isFinite(parsedCost) && parsedCost > 0 && parsedCost <= 10000000
        ? Number(parsedCost.toFixed(2))
        : 0;

    const recordId = editingRecord ? editingRecord.id : generateId('med');
    const ref = doc(db, 'pets', activePet.petCode, 'medicalRecords', recordId);

    setSaving(true);
    try {
      const commonFields = {
        petName: clampString(activePet.name, FIELD_LIMITS.petName),
        petSpecies: activePet.species,
        category,
        title: cleanTitle,
        visitDate: cleanDate,
        visitTime: cleanTime,
        vetClinic: cleanClinic,
        professionalName: cleanProf,
        professionalLicense: clampString(professionalLicense, FIELD_LIMITS.medProfessionalLicense),
        diagnosis: clampString(diagnosis, FIELD_LIMITS.medDiagnosis),
        treatment: clampString(treatment, FIELD_LIMITS.medTreatment),
        weightKg: safeWeight,
        nextVisitDate: cleanNext,
        costArs: safeCost,
        notes: clampString(notes, FIELD_LIMITS.medNotes),
        updatedAt: serverTimestamp(),
      };

      if (editingRecord) {
        await updateDoc(ref, commonFields);
        onNotify(`Registro médico actualizado para ${activePet.name}.`, 'success');
      } else {
        await setDoc(ref, {
          id: recordId,
          petCode: activePet.petCode,
          ownerId: uid,
          ...commonFields,
          createdAt: serverTimestamp(),
        });
        onNotify(`Nuevo registro guardado en el historial médico de ${activePet.name}.`, 'success');
      }
      setFormOpen(false);
      setEditingRecord(null);
    } catch (err) {
      try {
        handleFirestoreError(
          err,
          editingRecord ? OperationType.UPDATE : OperationType.CREATE,
          `pets/${activePet.petCode}/medicalRecords/${recordId}`
        );
      } catch {
        onNotify('No pudimos guardar el registro médico. Revisá los campos e intentá de nuevo.', 'warning');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!activePet || !confirmDelete) return;
    if (!emailVerified) {
      onNotify('Confirmá tu correo electrónico primero para eliminar registros.', 'warning');
      return;
    }
    try {
      await deleteDoc(doc(db, 'pets', activePet.petCode, 'medicalRecords', confirmDelete.id));
      onNotify('Registro eliminado del historial médico.', 'info');
      setConfirmDelete(null);
    } catch (err) {
      try {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `pets/${activePet.petCode}/medicalRecords/${confirmDelete.id}`
        );
      } catch {
        onNotify('No pudimos eliminar el registro médico.', 'warning');
      }
    }
  };

  // Smart KPI summaries
  const latestVisit = records[0] || null;
  const latestWeightRecord = useMemo(
    () => records.find((r) => r.weightKg > 0) || null,
    [records]
  );
  const nextUpcoming = useMemo(() => {
    const withNext = records
      .filter((r) => r.nextVisitDate && MEDICAL_DATE_REGEX.test(r.nextVisitDate))
      .map((r) => ({ record: r, days: getDaysUntil(r.nextVisitDate) }))
      .filter((item): item is { record: MedicalRecord; days: number } => item.days !== null)
      .sort((a, b) => a.days - b.days);
    const futureOrRecent = withNext.find((x) => x.days >= -14);
    return futureOrRecent || withNext[withNext.length - 1] || null;
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return records.filter((rec) => {
      if (categoryFilter !== 'all' && rec.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        rec.title.toLowerCase().includes(q) ||
        rec.vetClinic.toLowerCase().includes(q) ||
        rec.professionalName.toLowerCase().includes(q) ||
        rec.diagnosis.toLowerCase().includes(q) ||
        rec.treatment.toLowerCase().includes(q) ||
        rec.notes.toLowerCase().includes(q)
      );
    });
  }, [records, categoryFilter, searchTerm]);

  if (pets.length === 0) {
    return (
      <div className="rounded-[2rem] bg-white border border-[#E8D9C8] p-10 md:p-14 text-center">
        <div className="w-16 h-16 mx-auto rounded-3xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center mb-5">
          <Stethoscope className="w-8 h-8" />
        </div>
        <h2 className="font-display text-2xl font-semibold text-[#0E6E68] mb-2">
          Historial médico privado
        </h2>
        <p className="text-sm text-[#63564E] max-w-md mx-auto mb-7">
          Registrá primero tu perro o gato para llevar su ficha clínica digital completa: vacunas,
          controles, fecha y hora exacta, veterinaria y profesional que atendió.
        </p>
        <button
          type="button"
          onClick={onRegisterPet}
          className="px-6 py-3 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] cursor-pointer"
        >
          Registrar mi mascota
        </button>
      </div>
    );
  }

  const presets = activePet ? MEDICAL_QUICK_PRESETS[activePet.species] : [];

  return (
    <div className="space-y-6">
      {/* Top Pet Selector */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {pets.map((p) => {
            const active = activePet?.petCode === p.petCode;
            return (
              <button
                key={p.petCode}
                type="button"
                onClick={() => onSelectPetCode(p.petCode)}
                className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl border text-left transition-colors shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0E6E68] text-[#FFFBF6] border-[#0E6E68]'
                    : 'bg-white text-[#26201D] border-[#E8D9C8] hover:border-[#14857C]'
                }`}
              >
                <div className="w-8 h-8 rounded-xl overflow-hidden bg-[#F8EFE4] shrink-0">
                  <SafeImage
                    src={p.photoUrl}
                    alt={p.name}
                    className="w-full h-full object-cover"
                    fallbackLabel={p.name}
                  />
                </div>
                <div>
                  <p className="text-xs font-semibold leading-tight">{p.name}</p>
                  <p
                    className={`text-[10px] flex items-center gap-1 ${
                      active ? 'text-[#BCE6DF]' : 'text-[#63564E]'
                    }`}
                  >
                    {p.species === 'perro' ? (
                      <Dog className="w-3 h-3" />
                    ) : p.species === 'gato' ? (
                      <Cat className="w-3 h-3" />
                    ) : (
                      <PawMark className="w-3 h-3" />
                    )}
                    <span>{SPECIES_LABELS[p.species]}</span>
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir ficha clínica</span>
          </button>
          <button
            type="button"
            onClick={() => openNewForm()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar consulta</span>
          </button>
        </div>
      </div>

      {activePet && (
        <>
          {/* Pet Clinical Summary Card (always visible & included in print) */}
          <div className="rounded-[2rem] bg-white border border-[#E8D9C8] p-6 md:p-7">
            <div className="flex flex-col md:flex-row gap-5 items-start md:items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-2xl overflow-hidden bg-[#F8EFE4] border border-[#E8D9C8] shrink-0">
                  <SafeImage
                    src={activePet.photoUrl}
                    alt={`Ficha médica de ${activePet.name}`}
                    className="w-full h-full object-cover"
                    fallbackLabel={activePet.name}
                  />
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-[#14857C] mb-0.5">
                    Ficha médica privada · Acceso gratuito con tu cuenta
                  </p>
                  <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#0E6E68]">
                    {activePet.name}
                  </h2>
                  <p className="text-xs text-[#63564E] mt-0.5">
                    {[
                      SPECIES_LABELS[activePet.species],
                      activePet.breed,
                      activePet.age,
                      activePet.color,
                      SIZE_LABELS[activePet.size],
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-2 text-xs border-t md:border-t-0 md:border-l border-[#F8EFE4] pt-4 md:pt-0 md:pl-6 w-full md:w-auto">
                <div>
                  <p className="text-[10px] text-[#63564E]">Código collar</p>
                  <p className="font-mono font-semibold text-[#0E6E68]">{activePet.petCode}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#63564E]">Microchip</p>
                  <p className="font-mono text-[#26201D]">
                    {activePetPrivate?.microchipId || 'Sin registrar'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] text-[#63564E]">Vet. cabecera</p>
                  <p className="text-[#26201D] truncate max-w-[160px]">
                    {activePetPrivate?.vetName || 'Sin cargar'}
                  </p>
                </div>
              </div>
            </div>

            {(activePet.careNotes || activePetPrivate?.privateNotes) && (
              <div className="mt-5 pt-4 border-t border-[#F8EFE4] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                {activePet.careNotes && (
                  <div className="rounded-xl bg-[#FFFBF6] border border-[#F8EFE4] px-3.5 py-2.5">
                    <p className="text-[10px] font-semibold text-[#D44A3A] mb-0.5">
                      Alergias / Cuidados especiales
                    </p>
                    <p className="text-[#26201D] leading-relaxed">{activePet.careNotes}</p>
                  </div>
                )}
                {activePetPrivate?.privateNotes && (
                  <div className="rounded-xl bg-[#FFFBF6] border border-[#F8EFE4] px-3.5 py-2.5">
                    <p className="text-[10px] font-semibold text-[#0E6E68] mb-0.5">
                      Notas privadas del tutor
                    </p>
                    <p className="text-[#26201D] leading-relaxed">{activePetPrivate.privateNotes}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Smart Medical KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#E8D9C8] px-4 py-3.5">
              <p className="text-[11px] text-[#63564E] flex items-center gap-1.5 mb-1">
                <HeartPulse className="w-3.5 h-3.5 text-[#D44A3A]" />
                <span>Total registros</span>
              </p>
              <p className="font-display text-2xl font-semibold text-[#0E6E68] tabular-nums">
                {records.length}
              </p>
            </div>

            <div className="rounded-2xl bg-white border border-[#E8D9C8] px-4 py-3.5">
              <p className="text-[11px] text-[#63564E] flex items-center gap-1.5 mb-1">
                <Calendar className="w-3.5 h-3.5 text-[#14857C]" />
                <span>Última atención</span>
              </p>
              <p className="text-sm font-semibold text-[#0E6E68] truncate">
                {latestVisit ? formatLongSpanishDate(latestVisit.visitDate) : 'Sin visitas'}
              </p>
              {latestVisit && (
                <p className="text-[10px] text-[#63564E] font-mono">{latestVisit.visitTime} hs</p>
              )}
            </div>

            <div className="rounded-2xl bg-white border border-[#E8D9C8] px-4 py-3.5">
              <p className="text-[11px] text-[#63564E] flex items-center gap-1.5 mb-1">
                <Syringe className="w-3.5 h-3.5 text-[#D44A3A]" />
                <span>Próximo control</span>
              </p>
              {nextUpcoming ? (
                <>
                  <p className="text-sm font-semibold text-[#0E6E68] truncate">
                    {formatLongSpanishDate(nextUpcoming.record.nextVisitDate)}
                  </p>
                  <p
                    className={`text-[10px] font-medium ${
                      nextUpcoming.days < 0
                        ? 'text-[#B33628]'
                        : nextUpcoming.days <= 7
                        ? 'text-[#D44A3A]'
                        : 'text-[#14857C]'
                    }`}
                  >
                    {nextUpcoming.days < 0
                      ? `Vencido hace ${Math.abs(nextUpcoming.days)} días`
                      : nextUpcoming.days === 0
                      ? '¡Hoy!'
                      : `En ${nextUpcoming.days} días`}
                  </p>
                </>
              ) : (
                <p className="text-sm font-semibold text-[#63564E]">Sin agendar</p>
              )}
            </div>

            <div className="rounded-2xl bg-white border border-[#E8D9C8] px-4 py-3.5">
              <p className="text-[11px] text-[#63564E] flex items-center gap-1.5 mb-1">
                <Scale className="w-3.5 h-3.5 text-[#14857C]" />
                <span>Último peso</span>
              </p>
              <p className="font-display text-2xl font-semibold text-[#0E6E68] tabular-nums">
                {latestWeightRecord ? `${latestWeightRecord.weightKg} kg` : '—'}
              </p>
            </div>
          </div>

          {/* Smart Species Quick Presets */}
          <div className="no-print rounded-2xl bg-[#F8EFE4]/80 border border-[#E8D9C8] p-4">
            <p className="text-[11px] font-semibold text-[#0E6E68] flex items-center gap-1.5 mb-2.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D44A3A]" />
              <span>
                Carga rápida recomendada para {activePet.species === 'gato' ? 'gatos' : activePet.species === 'perro' ? 'perros' : 'tu mascota'}:
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              {presets.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => openNewForm(preset)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#E8D9C8] text-xs font-medium text-[#26201D] hover:border-[#0E6E68] hover:text-[#0E6E68] transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3 text-[#14857C]" />
                  <span>{preset.title}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Search & Category Filter */}
          <div className="no-print flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#63564E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por vacuna, veterinaria, profesional o diagnóstico..."
                className="w-full h-10 pl-10 pr-4 rounded-xl border border-[#DCC7B0] bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | MedicalCategory)}
              aria-label="Filtrar por tipo de atención"
              className="h-10 px-3 rounded-xl border border-[#DCC7B0] bg-white text-xs font-medium text-[#0E6E68]"
            >
              <option value="all">Todas las categorías ({records.length})</option>
              {(Object.keys(MEDICAL_CATEGORY_LABELS) as MedicalCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {MEDICAL_CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          {/* Timeline List */}
          {loading ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-3xl bg-[#F8EFE4]/70 border border-[#E8D9C8] animate-pulse"
                />
              ))}
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-[2rem] bg-white border border-[#E8D9C8] p-10 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center mb-3">
                <Stethoscope className="w-6 h-6" />
              </div>
              <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-1.5">
                {records.length === 0
                  ? `Todavía no cargaste atenciones para ${activePet.name}`
                  : 'No hay registros que coincidan con tu búsqueda'}
              </h3>
              <p className="text-xs text-[#63564E] max-w-sm mx-auto mb-5">
                Guardá vacunas, desparasitaciones, análisis y consultas con día, mes, año, hora,
                veterinaria y profesional que atendió.
              </p>
              {records.length === 0 && (
                <button
                  type="button"
                  onClick={() => openNewForm()}
                  className="px-5 py-2.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] cursor-pointer"
                >
                  Cargar primera atención
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRecords.map((rec) => {
                const nextDays = rec.nextVisitDate ? getDaysUntil(rec.nextVisitDate) : null;
                return (
                  <article
                    key={rec.id}
                    className="rounded-3xl bg-white border border-[#E8D9C8] p-5 md:p-6 break-inside-avoid"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold ${getCategoryStyle(
                              rec.category
                            )}`}
                          >
                            {MEDICAL_CATEGORY_LABELS[rec.category]}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-[#0E6E68]">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{formatLongSpanishDate(rec.visitDate)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-mono text-[#63564E]">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{rec.visitTime} hs</span>
                          </span>
                        </div>
                        <h3 className="font-display text-xl font-semibold text-[#0E6E68]">
                          {rec.title}
                        </h3>
                      </div>

                      <div className="no-print flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditForm(rec)}
                          aria-label={`Editar ${rec.title}`}
                          className="p-2 rounded-xl text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#0E6E68] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(rec)}
                          aria-label={`Eliminar ${rec.title}`}
                          className="p-2 rounded-xl text-[#63564E] hover:bg-[#FFF0EC] hover:text-[#B33628] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Vet clinic & attending professional */}
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#26201D] mb-4 pb-3 border-b border-[#F8EFE4]">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Stethoscope className="w-3.5 h-3.5 text-[#14857C]" />
                        <span>Veterinaria: {rec.vetClinic}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <UserRound className="w-3.5 h-3.5 text-[#D44A3A]" />
                        <span>
                          Profesional: {rec.professionalName}
                          {rec.professionalLicense ? ` (Mat. ${rec.professionalLicense})` : ''}
                        </span>
                      </span>
                      {rec.weightKg > 0 && (
                        <span className="inline-flex items-center gap-1 text-[#0E6E68] font-mono">
                          <Scale className="w-3.5 h-3.5" />
                          <span>{rec.weightKg} kg</span>
                        </span>
                      )}
                      {rec.costArs > 0 && (
                        <span className="text-[#63564E] font-mono">
                          $ {rec.costArs.toLocaleString('es-AR')}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                      {rec.diagnosis && (
                        <div className="rounded-xl bg-[#FFFBF6] border border-[#F8EFE4] px-3.5 py-2.5">
                          <p className="text-[10px] font-semibold text-[#0E6E68] mb-0.5">
                            Diagnóstico / Evaluación
                          </p>
                          <p className="text-[#26201D] whitespace-pre-line">{rec.diagnosis}</p>
                        </div>
                      )}
                      {rec.treatment && (
                        <div className="rounded-xl bg-[#FFFBF6] border border-[#F8EFE4] px-3.5 py-2.5">
                          <p className="text-[10px] font-semibold text-[#14857C] mb-0.5">
                            Tratamiento / Medicación
                          </p>
                          <p className="text-[#26201D] whitespace-pre-line">{rec.treatment}</p>
                        </div>
                      )}
                    </div>

                    {(rec.notes || rec.nextVisitDate) && (
                      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        {rec.notes ? (
                          <p className="text-[#63564E] italic">Nota: {rec.notes}</p>
                        ) : (
                          <span />
                        )}
                        {rec.nextVisitDate && (
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl font-medium shrink-0 ${
                              nextDays !== null && nextDays < 0
                                ? 'bg-[#FFF0EC] text-[#B33628]'
                                : 'bg-[#E0F4F1] text-[#0E6E68]'
                            }`}
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>
                              Próximo control: {formatLongSpanishDate(rec.nextVisitDate)}
                            </span>
                          </span>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ADD / EDIT MEDICAL RECORD MODAL */}
      <AnimatePresence>
        {formOpen && activePet && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
            onClick={() => !saving && setFormOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-[2rem] bg-[#FFFBF6] border border-[#E8D9C8] shadow-2xl overflow-hidden my-6"
            >
              <div className="flex items-center justify-between gap-4 px-6 py-5 bg-[#0E6E68] text-[#FFFBF6]">
                <div>
                  <p className="text-[11px] text-[#BCE6DF]">
                    Historial médico privado · {SPECIES_LABELS[activePet.species]}
                  </p>
                  <h3 className="font-display text-2xl font-semibold">
                    {editingRecord
                      ? `Editar atención de ${activePet.name}`
                      : `Nueva atención para ${activePet.name}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => !saving && setFormOpen(false)}
                  aria-label="Cerrar formulario médico"
                  className="p-2 rounded-xl hover:bg-white/15 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveRecord} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Tipo de atención *
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as MedicalCategory)}
                      className="w-full h-11 px-3 rounded-xl border border-[#DCC7B0] bg-white text-sm"
                    >
                      {(Object.keys(MEDICAL_CATEGORY_LABELS) as MedicalCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {MEDICAL_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Motivo / Vacuna / Procedimiento *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.medTitle}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Ej: Vacuna Séxtuple anual"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>

                {/* Date (day/month/year) & exact time */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-[#F8EFE4]/70 border border-[#E8D9C8] p-4">
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Fecha (día, mes y año) *
                    </label>
                    <input
                      type="date"
                      required
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Hora exacta de atención *
                    </label>
                    <input
                      type="time"
                      required
                      value={visitTime}
                      onChange={(e) => setVisitTime(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>

                {/* Vet clinic & attending professional */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Veterinaria / Clínica *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.medVetClinic}
                      value={vetClinic}
                      onChange={(e) => setVetClinic(e.target.value)}
                      placeholder="Ej: Veterinaria San Roque"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Profesional que atendió *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={FIELD_LIMITS.medProfessionalName}
                      value={professionalName}
                      onChange={(e) => setProfessionalName(e.target.value)}
                      placeholder="Ej: Dra. María Gómez"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Matrícula (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.medProfessionalLicense}
                      value={professionalLicense}
                      onChange={(e) => setProfessionalLicense(e.target.value)}
                      placeholder="Ej: MP 12456"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Peso en kg (opcional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="200"
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      placeholder="Ej: 12.5"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Costo $ ARS (opcional)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="10000000"
                      value={costArs}
                      onChange={(e) => setCostArs(e.target.value)}
                      placeholder="Ej: 25000"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                    Diagnóstico / Hallazgos clínicos
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.medDiagnosis}
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                    placeholder="Estado general, temperatura, resultados de estudios o indicaciones..."
                    className="w-full p-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 resize-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                    Tratamiento / Medicación y dosis
                  </label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.medTreatment}
                    value={treatment}
                    onChange={(e) => setTreatment(e.target.value)}
                    placeholder="Ej: Vacuna lote A432 / Antibiótico 1 comprimido cada 12 hs por 7 días..."
                    className="w-full p-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Próximo control / refuerzo (opcional)
                    </label>
                    <input
                      type="date"
                      value={nextVisitDate}
                      onChange={(e) => setNextVisitDate(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                      Observaciones adicionales
                    </label>
                    <input
                      type="text"
                      maxLength={FIELD_LIMITS.medNotes}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Reacciones, dieta, recordatorio..."
                      className="w-full h-11 px-3.5 rounded-xl border border-[#DCC7B0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 pt-3 border-t border-[#F8EFE4]">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setFormOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-[#E8D9C8] bg-white text-sm text-[#63564E] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-6 py-2.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-semibold hover:bg-[#0A5652] disabled:opacity-60 cursor-pointer"
                  >
                    {saving ? 'Guardando...' : editingRecord ? 'Guardar cambios' : 'Guardar atención'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal (never window.confirm) */}
      <AnimatePresence>
        {confirmDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            onClick={() => setConfirmDelete(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 shadow-xl"
            >
              <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2">
                Eliminar registro médico
              </h3>
              <p className="text-sm text-[#63564E] leading-relaxed mb-6">
                ¿Querés borrar «{confirmDelete.title}» del {formatLongSpanishDate(confirmDelete.visitDate)}? Esta acción no se puede deshacer.
              </p>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(null)}
                  className="px-4 py-2 rounded-xl border border-[#E8D9C8] bg-white text-sm text-[#63564E] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDeleteRecord()}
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
