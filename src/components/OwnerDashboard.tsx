import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Home,
  LogOut,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  QrCode,
  ShieldCheck,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { findNextAvailableCode, getOfficialCodeSerial } from '../lib/codes';
import {
  db,
  handleFirestoreError,
  logOut,
  OperationType,
  resendVerificationEmail,
} from '../lib/firebase';
import { getAccuracyLabel } from '../lib/geolocation';
import {
  getCachedAddress,
  isPlaceholderZoneLabel,
  ResolvedAddress,
  reverseGeocodeAddress,
} from '../lib/geocoding';
import { cachePetPhoto } from '../lib/storage';
import {
  clampString,
  DEFAULT_MAP_CENTER,
  formatFullDate,
  formatRelativeDate,
  generatePetCode,
  jitterCoordinates,
  sanitizePhoneForWhatsApp,
} from '../lib/utils';
import {
  CollarCode,
  CommunityEvent,
  CURATED_PHOTOS,
  FIELD_LIMITS,
  Pet,
  PET_STATUS_LABELS,
  PetPrivate,
  PetStatus,
  PrivateChatThread,
  PrivateSighting,
  SIZE_LABELS,
  SPECIES_LABELS,
  UserProfile,
} from '../types';
import { CommunityAlertsMap } from './CommunityAlertsMap';
import { HuellitasMap, MapMarkerItem } from './HuellitasMap';
import { MedicalHistoryPanel } from './MedicalHistoryPanel';
import { MembershipCard } from './MembershipCard';
import { NfcQrModal } from './NfcQrModal';
import { OwnerChatInbox } from './OwnerChatInbox';
import { PawMark, ReunionPawBurst } from './PawMark';
import { PetFormModal, PetFormPayload } from './PetFormModal';
import { PWAInstallButton } from './PWAInstallButton';
import { SafeImage } from './SafeImage';

interface OwnerDashboardProps {
  user: User | null;
  authReady: boolean;
  emailVerified?: boolean;
  isAdmin?: boolean;
  lostAlerts: Pet[];
  loadingLostAlerts: boolean;
  communityEvents: CommunityEvent[];
  loadingCommunityEvents: boolean;
  onOpenAuth: () => void;
  onRefreshUser: () => Promise<void>;
  onSimulateScan: (petCode: string, source?: 'nfc' | 'qr') => void;
  onSimulateNfcEntry: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'warning') => void;
}

type OwnerTab = 'pets' | 'medical' | 'sightings' | 'community' | 'chats' | 'profile';

export function OwnerDashboard({
  user,
  authReady,
  emailVerified: emailVerifiedProp,
  isAdmin = false,
  lostAlerts,
  loadingLostAlerts,
  communityEvents,
  loadingCommunityEvents,
  onOpenAuth,
  onRefreshUser,
  onSimulateScan,
  onSimulateNfcEntry,
  onNotify,
}: OwnerDashboardProps) {
  const [tab, setTab] = useState<OwnerTab>('pets');
  const [medicalPetCode, setMedicalPetCode] = useState<string | null>(null);
  const [pets, setPets] = useState<Pet[]>([]);
  const [petPrivates, setPetPrivates] = useState<Record<string, PetPrivate>>({});
  const [collarCodesMap, setCollarCodesMap] = useState<Record<string, CollarCode>>({});
  const [collarCodesLoaded, setCollarCodesLoaded] = useState(false);
  const [sightings, setSightings] = useState<PrivateSighting[]>([]);
  const [chatThreads, setChatThreads] = useState<PrivateChatThread[]>([]);
  const [loadingPets, setLoadingPets] = useState(true);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPet, setEditingPet] = useState<Pet | null>(null);
  const [nfcPet, setNfcPet] = useState<Pet | null>(null);
  const [confirmDeletePet, setConfirmDeletePet] = useState<Pet | null>(null);
  const [selectedPetFilter, setSelectedPetFilter] = useState<string>('all');
  const [sightingFilter, setSightingFilter] = useState<'active' | 'resolved'>('active');
  const [resolvingPetCode, setResolvingPetCode] = useState<string | null>(null);
  const [selectedSightingId, setSelectedSightingId] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [resolvedAddresses, setResolvedAddresses] = useState<Record<string, ResolvedAddress>>({});

  const usedPetCodes = useMemo(
    () => new Set(pets.map((p) => p.petCode.toUpperCase())),
    [pets]
  );

  const uid = user?.uid;
  const emailVerified = emailVerifiedProp ?? Boolean(user?.emailVerified);

  // Ensure owner profile doc exists and load it
  useEffect(() => {
    if (!authReady || !uid || !user) return;
    if (!emailVerified) return;
    let cancelled = false;
    async function loadProfile() {
      const ref = doc(db, 'users', uid!);
      try {
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          if (!cancelled) {
            setProfile(data);
            setDisplayName(data.displayName);
            setOwnerPhone(data.phone || '');
            setNotificationsEnabled(data.notificationsEnabled);
          }
        } else {
          const initialName = clampString(
            user!.displayName || user!.email?.split('@')[0] || 'Propietario',
            FIELD_LIMITS.displayName
          );
          const initialEmail = clampString(user!.email || 'owner@huellitas.app', FIELD_LIMITS.email);
          await setDoc(ref, {
            uid: uid!,
            displayName: initialName,
            email: initialEmail,
            phone: '',
            notificationsEnabled: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (!cancelled) {
            setDisplayName(initialName);
            setOwnerPhone('');
            setNotificationsEnabled(true);
          }
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${uid}`);
        } catch {
          // Non-fatal fallback to auth metadata
          if (!cancelled) {
            setDisplayName(user!.displayName || 'Propietario');
          }
        }
      }
    }
    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, user, emailVerified]);

  // Live subscription to owner's pets
  useEffect(() => {
    if (!authReady || !uid) {
      setPets([]);
      setLoadingPets(false);
      return;
    }
    setLoadingPets(true);
    const q = query(
      collection(db, 'pets'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Pet);
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setPets(list);
        setLoadingPets(false);
      },
      (err) => {
        setLoadingPets(false);
        handleFirestoreError(err, OperationType.LIST, 'pets');
      }
    );
    return unsub;
  }, [authReady, uid]);

  // One-time load of private home data (owner only)
  useEffect(() => {
    if (!authReady || !uid) {
      setPetPrivates({});
      return;
    }
    let cancelled = false;
    async function loadPrivates() {
      try {
        const q = query(
          collection(db, 'petPrivate'),
          where('ownerId', '==', uid),
          limit(30)
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          const map: Record<string, PetPrivate> = {};
          snap.docs.forEach((d) => {
            map[d.id] = d.data() as PetPrivate;
          });
          setPetPrivates(map);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'petPrivate');
        } catch {
          // Ignore silently in UI
        }
      }
    }
    void loadPrivates();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, pets.length]);

  // One-time load of owner's claimed collarCodes (tracks pre-established QR activation state)
  useEffect(() => {
    if (!authReady || !uid) {
      setCollarCodesMap({});
      setCollarCodesLoaded(false);
      return;
    }
    let cancelled = false;
    async function loadCollarCodes() {
      try {
        const q = query(
          collection(db, 'collarCodes'),
          where('ownerId', '==', uid),
          limit(30)
        );
        const snap = await getDocs(q);
        if (!cancelled) {
          const map: Record<string, CollarCode> = {};
          snap.docs.forEach((d) => {
            const data = d.data() as CollarCode;
            map[data.code] = data;
          });
          setCollarCodesMap(map);
        }
      } catch {
        // Non-fatal fallback
      } finally {
        if (!cancelled) setCollarCodesLoaded(true);
      }
    }
    void loadCollarCodes();
    return () => {
      cancelled = true;
    };
  }, [authReady, uid, pets.length]);

  // Live subscription to exact private sightings
  useEffect(() => {
    if (!authReady || !uid) {
      setSightings([]);
      return;
    }
    const q = query(
      collection(db, 'privateSightings'),
      where('ownerId', '==', uid),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PrivateSighting, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = a.createdAt?.toMillis?.() ?? Date.now();
          const tb = b.createdAt?.toMillis?.() ?? Date.now();
          return tb - ta;
        });
        setSightings(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'privateSightings');
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Live subscription to private finder <-> owner chat threads
  useEffect(() => {
    if (!authReady || !uid) {
      setChatThreads([]);
      return;
    }
    const q = query(
      collection(db, 'privateChats'),
      where('ownerId', '==', uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PrivateChatThread, 'id'>),
        }));
        list.sort((a, b) => {
          const ta = a.updatedAt?.toMillis?.() ?? Date.now();
          const tb = b.updatedAt?.toMillis?.() ?? Date.now();
          return tb - ta;
        });
        setChatThreads(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'privateChats');
        } catch {
          // Graceful recovery
        }
      }
    );
    return unsub;
  }, [authReady, uid]);

  const requireVerifiedEmail = () => {
    if (!emailVerified) {
      onNotify(
        'Confirmá primero tu correo electrónico desde el enlace que te enviamos para guardar cambios.',
        'warning'
      );
      return false;
    }
    return true;
  };

  const handleSavePet = async (payload: PetFormPayload, isEditing: boolean) => {
    if (!uid) return;
    if (!requireVerifiedEmail()) {
      throw new Error('Missing or insufficient permissions: email not verified');
    }
    const petRef = doc(db, 'pets', payload.petCode);
    const privateRef = doc(db, 'petPrivate', payload.petCode);

    try {
      if (isEditing && editingPet) {
        const batch = writeBatch(db);
        batch.update(petRef, {
          name: payload.name,
          species: payload.species,
          breed: payload.breed,
          age: payload.age,
          color: payload.color,
          size: payload.size,
          traits: payload.traits,
          careNotes: payload.careNotes,
          photoUrl: payload.photoUrl,
          publicContactName: '',
          publicContactPhone: payload.publicContactPhone,
          publicContactEmail: '',
          shareContactPublicly: payload.shareContactPublicly,
          approxAreaName: payload.approxAreaName,
          approxLat: payload.approxLat,
          approxLng: payload.approxLng,
          rewardNote: payload.rewardNote,
          updatedAt: serverTimestamp(),
        });
        const privateData = {
          petCode: payload.petCode,
          ownerId: uid,
          exactHomeAddress: payload.exactHomeAddress,
          exactHomeLat: payload.exactHomeLat,
          exactHomeLng: payload.exactHomeLng,
          microchipId: payload.microchipId,
          vetName: payload.vetName,
          vetPhone: payload.vetPhone,
          privateNotes: payload.privateNotes,
          updatedAt: serverTimestamp(),
        };
        if (petPrivates[payload.petCode]) {
          batch.update(privateRef, privateData);
        } else {
          batch.set(privateRef, privateData);
        }
        if (payload.pendingPhotoDataUrl) {
          const photoRef = doc(db, 'petPhotos', payload.petCode);
          const photoSnap = await getDoc(photoRef);
          const photoData = {
            petCode: payload.petCode,
            ownerId: uid,
            dataUrl: payload.pendingPhotoDataUrl,
            updatedAt: serverTimestamp(),
          };
          if (photoSnap.exists()) {
            batch.update(photoRef, {
              dataUrl: payload.pendingPhotoDataUrl,
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(photoRef, photoData);
          }
        }
        await batch.commit();
        if (payload.pendingPhotoDataUrl) {
          cachePetPhoto(payload.petCode, payload.pendingPhotoDataUrl);
        }
        setPetPrivates((prev) => ({
          ...prev,
          [payload.petCode]: { ...privateData, updatedAt: null },
        }));
        onNotify(`Ficha de ${payload.name} actualizada.`, 'success');
      } else {
        const batch = writeBatch(db);
        batch.set(petRef, {
          petCode: payload.petCode,
          ownerId: uid,
          name: payload.name,
          species: payload.species,
          breed: payload.breed,
          age: payload.age,
          color: payload.color,
          size: payload.size,
          traits: payload.traits,
          careNotes: payload.careNotes,
          photoUrl: payload.photoUrl,
          publicContactName: '',
          publicContactPhone: payload.publicContactPhone,
          publicContactEmail: '',
          shareContactPublicly: payload.shareContactPublicly,
          status: 'safe' as PetStatus,
          alertsEnabled: true,
          approxAreaName: payload.approxAreaName,
          approxLat: payload.approxLat,
          approxLng: payload.approxLng,
          rewardNote: payload.rewardNote,
          nfcWritesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(privateRef, {
          petCode: payload.petCode,
          ownerId: uid,
          exactHomeAddress: payload.exactHomeAddress,
          exactHomeLat: payload.exactHomeLat,
          exactHomeLng: payload.exactHomeLng,
          microchipId: payload.microchipId,
          vetName: payload.vetName,
          vetPhone: payload.vetPhone,
          privateNotes: payload.privateNotes,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'collarCodes', payload.petCode), {
          code: payload.petCode,
          serial: getOfficialCodeSerial(payload.petCode),
          petCode: payload.petCode,
          ownerId: uid,
          status: 'used',
          claimedAt: serverTimestamp(),
          qrActivated: true,
          qrActivatedAt: serverTimestamp(),
        });
        if (payload.pendingPhotoDataUrl) {
          batch.set(doc(db, 'petPhotos', payload.petCode), {
            petCode: payload.petCode,
            ownerId: uid,
            dataUrl: payload.pendingPhotoDataUrl,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        if (payload.pendingPhotoDataUrl) {
          cachePetPhoto(payload.petCode, payload.pendingPhotoDataUrl);
        }
        const createdPet: Pet = {
          petCode: payload.petCode,
          ownerId: uid,
          name: payload.name,
          species: payload.species,
          breed: payload.breed,
          age: payload.age,
          color: payload.color,
          size: payload.size,
          traits: payload.traits,
          careNotes: payload.careNotes,
          photoUrl: payload.photoUrl,
          publicContactName: '',
          publicContactPhone: payload.publicContactPhone,
          publicContactEmail: '',
          shareContactPublicly: payload.shareContactPublicly,
          status: 'safe' as PetStatus,
          alertsEnabled: true,
          approxAreaName: payload.approxAreaName,
          approxLat: payload.approxLat,
          approxLng: payload.approxLng,
          rewardNote: payload.rewardNote,
          nfcWritesCount: 0,
          createdAt: null,
          updatedAt: null,
        };
        setPetPrivates((prev) => ({
          ...prev,
          [payload.petCode]: {
            petCode: payload.petCode,
            ownerId: uid,
            exactHomeAddress: payload.exactHomeAddress,
            exactHomeLat: payload.exactHomeLat,
            exactHomeLng: payload.exactHomeLng,
            microchipId: payload.microchipId,
            vetName: payload.vetName,
            vetPhone: payload.vetPhone,
            privateNotes: payload.privateNotes,
            updatedAt: null,
          },
        }));
        setCollarCodesMap((prev) => ({
          ...prev,
          [payload.petCode]: {
            code: payload.petCode,
            serial: getOfficialCodeSerial(payload.petCode),
            petCode: payload.petCode,
            ownerId: uid,
            status: 'used',
            claimedAt: null,
            qrActivated: true,
            qrActivatedAt: null,
          },
        }));
        setNfcPet(createdPet);
        onNotify(
          `¡QR oficial activado para ${payload.name} (${payload.petCode})! Ya podés descargarlo para el collar.`,
          'success'
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `pets/${payload.petCode}`);
    }
  };

  const handleCreateQuickSample = async () => {
    if (!uid || !requireVerifiedEmail()) return;
    const localUsed = new Set(usedPetCodes);
    let code = '';
    for (let attempt = 0; attempt < 25; attempt++) {
      const suggested = findNextAvailableCode(localUsed);
      const candidate = suggested ? suggested.code : generatePetCode('Milo');
      localUsed.add(candidate);
      try {
        const [pSnap, cSnap] = await Promise.all([
          getDoc(doc(db, 'pets', candidate)),
          getDoc(doc(db, 'collarCodes', candidate)),
        ]);
        if (!pSnap.exists() && !cSnap.exists()) {
          code = candidate;
          break;
        }
      } catch {
        code = candidate;
        break;
      }
    }
    if (!code) {
      code = generatePetCode('Milo');
    }
    const approx = jitterCoordinates(DEFAULT_MAP_CENTER.lat, DEFAULT_MAP_CENTER.lng);
    try {
      await handleSavePet(
        {
          petCode: code,
          name: 'Milo',
          species: 'gato',
          breed: 'Atigrado naranja',
          age: '2 años',
          color: 'Naranja y blanco',
          size: 'pequeño',
          traits: 'Collar fino verde oscuro con medalla de bronce. Muy curioso y manso.',
          careNotes: 'Sin alergias conocidas. Se asusta con ruidos fuertes.',
          photoUrl: CURATED_PHOTOS[1].url,
          publicContactName: '',
          publicContactPhone: ownerPhone || '',
          publicContactEmail: '',
          shareContactPublicly: true,
          approxAreaName: 'Zona céntrica',
          approxLat: approx.lat,
          approxLng: approx.lng,
          rewardNote: '',
          exactHomeAddress: '',
          exactHomeLat: DEFAULT_MAP_CENTER.lat,
          exactHomeLng: DEFAULT_MAP_CENTER.lng,
          microchipId: '',
          vetName: '',
          vetPhone: '',
          privateNotes: '',
        },
        false
      );
    } catch {
      onNotify('No se pudo crear la mascota de ejemplo.', 'warning');
    }
  };

  const handleUpdateStatus = async (pet: Pet, newStatus: PetStatus) => {
    if (!requireVerifiedEmail()) return;
    try {
      await updateDoc(doc(db, 'pets', pet.petCode), {
        status: newStatus,
        alertsEnabled: newStatus === 'lost' ? true : pet.alertsEnabled,
        updatedAt: serverTimestamp(),
      });
      if (newStatus === 'reunited') {
        setCelebrating(true);
        window.setTimeout(() => setCelebrating(false), 1800);
        onNotify(`¡Qué alegría! ${pet.name} volvió a casa con su familia.`, 'success');
      } else if (newStatus === 'lost') {
        onNotify(`Alerta de búsqueda activada para ${pet.name}. Ya es visible en «Te Encontré».`, 'warning');
      } else {
        onNotify(`${pet.name} ahora figura como «En casa».`, 'success');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `pets/${pet.petCode}`);
    }
  };

  const handleToggleAlerts = async (pet: Pet) => {
    if (!requireVerifiedEmail()) return;
    try {
      const next = !pet.alertsEnabled;
      await updateDoc(doc(db, 'pets', pet.petCode), {
        alertsEnabled: next,
        updatedAt: serverTimestamp(),
      });
      onNotify(
        next
          ? `Avisos automáticos reactivados para ${pet.name}.`
          : `Avisos automáticos desactivados para ${pet.name}.`,
        'info'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `pets/${pet.petCode}`);
    }
  };

  const handleActivateQr = async (pet: Pet) => {
    if (!uid || !requireVerifiedEmail()) return;
    if (pet.ownerId !== uid) {
      onNotify('Solo el propietario de esta mascota puede activar su QR oficial.', 'warning');
      return;
    }
    const serial = getOfficialCodeSerial(pet.petCode);
    const codeRef = doc(db, 'collarCodes', pet.petCode);
    try {
      const existingSnap = await getDoc(codeRef);
      if (existingSnap.exists()) {
        await updateDoc(codeRef, {
          qrActivated: true,
          qrActivatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(codeRef, {
          code: pet.petCode,
          serial,
          petCode: pet.petCode,
          ownerId: uid,
          status: 'used',
          claimedAt: serverTimestamp(),
          qrActivated: true,
          qrActivatedAt: serverTimestamp(),
        });
      }
      setCollarCodesMap((prev) => ({
        ...prev,
        [pet.petCode]: {
          code: pet.petCode,
          serial,
          petCode: pet.petCode,
          ownerId: uid,
          status: 'used',
          claimedAt: prev[pet.petCode]?.claimedAt ?? null,
          qrActivated: true,
          qrActivatedAt: null,
        },
      }));
      onNotify(
        `¡QR oficial de ${pet.name} activado! Ya podés descargar el sticker para el collar.`,
        'success'
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `collarCodes/${pet.petCode}`);
      } catch {
        onNotify('No pudimos activar el QR oficial. Revisá tu conexión.', 'warning');
      }
    }
  };

  const handleIncrementNfcWrite = async (petCode: string) => {
    if (!requireVerifiedEmail()) return;
    const target = pets.find((p) => p.petCode === petCode);
    if (!target) return;
    try {
      await updateDoc(doc(db, 'pets', petCode), {
        nfcWritesCount: (target.nfcWritesCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `pets/${petCode}`);
    }
  };

  const handleConfirmDeletePet = async () => {
    if (!confirmDeletePet || !requireVerifiedEmail()) return;
    const code = confirmDeletePet.petCode;
    const name = confirmDeletePet.name;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'pets', code));
      if (petPrivates[code]) {
        batch.delete(doc(db, 'petPrivate', code));
      }
      await batch.commit();

      // Release collar code, stored photo, and private medical history (best-effort)
      try {
        await deleteDoc(doc(db, 'collarCodes', code));
      } catch {
        // Older record may not have a collarCodes document
      }
      try {
        await deleteDoc(doc(db, 'petPhotos', code));
      } catch {
        // Record may not have a custom uploaded photo in petPhotos
      }
      try {
        const medSnap = await getDocs(
          query(
            collection(db, 'pets', code, 'medicalRecords'),
            where('ownerId', '==', uid),
            limit(100)
          )
        );
        if (!medSnap.empty) {
          const medBatch = writeBatch(db);
          medSnap.docs.forEach((d) => medBatch.delete(d.ref));
          await medBatch.commit();
        }
      } catch {
        // Best-effort cleanup
      }

      setPetPrivates((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
      setCollarCodesMap((prev) => {
        const next = { ...prev };
        delete next[code];
        return next;
      });
      setConfirmDeletePet(null);
      onNotify(`Se eliminó el registro de ${name} y se liberó el código ${code}.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `pets/${code}`);
    }
  };

  const handleResolvePetEvents = async (pet: Pet) => {
    if (!requireVerifiedEmail()) return;
    setResolvingPetCode(pet.petCode);
    try {
      // 1. Deactivate all active public sightings for this pet so they leave the public map
      const pubSnap = await getDocs(
        query(collection(db, 'pets', pet.petCode, 'publicSightings'), limit(50))
      );
      const batch = writeBatch(db);
      let batchOps = 0;

      pubSnap.docs.forEach((d) => {
        const data = d.data() as { active?: boolean };
        if (data.active !== false) {
          batch.update(d.ref, { active: false });
          batchOps++;
        }
      });

      // 2. Deactivate all active private sightings for this pet so they leave the private map
      const activePriv = sightings.filter(
        (s) => s.petCode === pet.petCode && s.active !== false
      );
      activePriv.forEach((s) => {
        batch.update(doc(db, 'privateSightings', s.id), {
          active: false,
          isRead: true,
        });
        batchOps++;
      });

      // 3. Mark pet as reunited ("Llegó a casa")
      batch.update(doc(db, 'pets', pet.petCode), {
        status: 'reunited' as PetStatus,
        updatedAt: serverTimestamp(),
      });
      batchOps++;

      if (batchOps > 0) {
        await batch.commit();
      }

      setSelectedSightingId(null);
      setCelebrating(true);
      window.setTimeout(() => setCelebrating(false), 1800);
      onNotify(
        `¡Qué alegría! ${pet.name} llegó a casa y sus eventos fueron retirados del mapa.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `pets/${pet.petCode}`);
    } finally {
      setResolvingPetCode(null);
    }
  };

  const handleResolveSingleSighting = async (s: PrivateSighting) => {
    if (!requireVerifiedEmail()) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'privateSightings', s.id), {
        active: false,
        isRead: true,
      });
      // Attempt matching publicSighting update if it exists
      const pubRef = doc(db, 'pets', s.petCode, 'publicSightings', s.id);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists()) {
        batch.update(pubRef, { active: false });
      }
      await batch.commit();
      onNotify(`Evento de ${s.petName} retirado del mapa.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `privateSightings/${s.id}`);
    }
  };

  const handleMarkSightingRead = async (s: PrivateSighting) => {
    if (s.isRead) return;
    try {
      await updateDoc(doc(db, 'privateSightings', s.id), {
        isRead: true,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `privateSightings/${s.id}`);
    }
  };

  const handleDeleteSighting = async (s: PrivateSighting) => {
    try {
      await deleteDoc(doc(db, 'privateSightings', s.id));
      onNotify('Avistamiento eliminado del historial privado.', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `privateSightings/${s.id}`);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!uid || !requireVerifiedEmail()) return;
    setSavingProfile(true);
    try {
      const cleanName = clampString(displayName || 'Propietario', FIELD_LIMITS.displayName);
      const cleanPhone = clampString(ownerPhone, FIELD_LIMITS.phone);
      const profileRef = doc(db, 'users', uid);
      if (profile) {
        await updateDoc(profileRef, {
          displayName: cleanName,
          phone: cleanPhone,
          notificationsEnabled,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(profileRef, {
          uid,
          displayName: cleanName,
          email: clampString(user?.email || 'owner@huellitas.app', FIELD_LIMITS.email),
          phone: cleanPhone,
          notificationsEnabled,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfile({
          uid,
          displayName: cleanName,
          email: clampString(user?.email || 'owner@huellitas.app', FIELD_LIMITS.email),
          phone: cleanPhone,
          notificationsEnabled,
        });
      }
      onNotify('Perfil de propietario guardado en HUELLITAS.', 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const activeSightingsCount = sightings.filter((s) => s.active !== false).length;
  const activeSightingsByPet = useMemo(() => {
    const counts = new Map<string, number>();
    sightings.forEach((s) => {
      if (s.active !== false) {
        counts.set(s.petCode, (counts.get(s.petCode) || 0) + 1);
      }
    });
    return counts;
  }, [sightings]);

  const unreadCount = sightings.filter((s) => !s.isRead && s.active !== false).length;
  const unreadChatsCount = useMemo(
    () => chatThreads.reduce((acc, t) => acc + (t.unreadForOwner || 0), 0),
    [chatThreads]
  );
  const lostCount = pets.filter((p) => p.status === 'lost').length;
  const totalNfcWrites = pets.reduce((acc, p) => acc + (p.nfcWritesCount || 0), 0);

  const filteredSightings = useMemo(() => {
    const byPet =
      selectedPetFilter === 'all'
        ? sightings
        : sightings.filter((s) => s.petCode === selectedPetFilter);
    return sightingFilter === 'active'
      ? byPet.filter((s) => s.active !== false)
      : byPet.filter((s) => s.active === false);
  }, [sightings, selectedPetFilter, sightingFilter]);

  // Lazily reverse-geocode sighting coordinates into street + house number (cached)
  useEffect(() => {
    let cancelled = false;
    const missing: PrivateSighting[] = [];
    const hydrated: Record<string, ResolvedAddress> = {};

    filteredSightings.forEach((s) => {
      if (resolvedAddresses[s.id]) return;
      const cached = getCachedAddress(s.exactLat, s.exactLng);
      if (cached) {
        hydrated[s.id] = cached;
      } else {
        missing.push(s);
      }
    });

    if (Object.keys(hydrated).length > 0) {
      setResolvedAddresses((prev) => ({ ...prev, ...hydrated }));
    }

    if (missing.length === 0) return;

    const controller = new AbortController();
    (async () => {
      for (const s of missing) {
        if (cancelled || controller.signal.aborted) break;
        const addr = await reverseGeocodeAddress(s.exactLat, s.exactLng, controller.signal);
        if (cancelled || controller.signal.aborted) break;
        setResolvedAddresses((prev) => (prev[s.id] ? prev : { ...prev, [s.id]: addr }));
        if (missing.length > 1) {
          await new Promise((r) => window.setTimeout(r, 900));
        }
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredSightings]);

  const getSightingAddress = (s: PrivateSighting): string => {
    const resolved = resolvedAddresses[s.id];
    if (resolved?.fullAddress) return resolved.fullAddress;
    if (!isPlaceholderZoneLabel(s.zoneLabel)) {
      const ownerPet = pets.find((p) => p.petCode === s.petCode);
      if (!ownerPet || s.zoneLabel !== ownerPet.approxAreaName) {
        return s.zoneLabel;
      }
    }
    return '';
  };

  const privateMapMarkers: MapMarkerItem[] = useMemo(() => {
    const items: MapMarkerItem[] = [];
    // Add home markers for filtered pets
    const relevantPets =
      selectedPetFilter === 'all'
        ? pets
        : pets.filter((p) => p.petCode === selectedPetFilter);

    relevantPets.forEach((p) => {
      const priv = petPrivates[p.petCode];
      const lat = priv?.exactHomeLat ?? p.approxLat;
      const lng = priv?.exactHomeLng ?? p.approxLng;
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        items.push({
          id: `home-${p.petCode}`,
          lat,
          lng,
          label: `Hogar de ${p.name}`,
          petName: p.name,
          address: priv?.exactHomeAddress || undefined,
          sublabel: priv?.exactHomeAddress ? 'Ubicación exacta privada' : 'Ubicación aproximada del hogar',
          kind: 'home',
        });
      }
    });

    // Plot only active sightings on the live map (resolved events leave the map)
    if (sightingFilter === 'active') {
      const petSpeciesByCode = new Map(pets.map((p) => [p.petCode, p.species]));
      const ordered = [...filteredSightings].reverse();
      ordered.forEach((s, idx) => {
        const resolved = resolvedAddresses[s.id];
        const displayAddress =
          resolved?.fullAddress ||
          (!isPlaceholderZoneLabel(s.zoneLabel) &&
          s.zoneLabel !== pets.find((p) => p.petCode === s.petCode)?.approxAreaName
            ? s.zoneLabel
            : undefined);
        items.push({
          id: s.id,
          lat: s.exactLat,
          lng: s.exactLng,
          label: `${s.petName} · Avistamiento #${idx + 1}`,
          petName: s.petName,
          address: displayAddress,
          sublabel: `${formatFullDate(s.createdAt)} · ${s.finderMessage || 'Sin nota'}`,
          kind: 'sighting',
          species: petSpeciesByCode.get(s.petCode),
          indexNumber: idx + 1,
          accuracyMeters: s.accuracyMeters,
          pulsing: true,
        });
      });
    }

    return items;
  }, [pets, petPrivates, filteredSightings, selectedPetFilter, sightingFilter, resolvedAddresses]);

  // Signed-out gate for Soy Dueño
  if (!authReady) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-20 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center animate-pulse mb-3">
          <PawMark className="w-6 h-6" />
        </div>
        <p className="text-sm text-[#63564E]">Verificando sesión en HUELLITAS...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-5xl mx-auto px-5 md:px-8 py-14 md:py-20">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          className="grid grid-cols-1 md:grid-cols-12 gap-8 items-stretch rounded-[2rem] overflow-hidden bg-white border border-[#E8D9C8]"
        >
          <div className="md:col-span-6 p-8 md:p-11 flex flex-col justify-center">
            <p className="text-xs font-medium text-[#14857C] mb-2">
              Ingreso «Soy Dueño»
            </p>
            <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68] mb-3">
              Protegé cada paseo de tu mascota
            </h1>
            <p className="text-sm text-[#63564E] leading-relaxed mb-7">
              Ingresá o creá tu cuenta con Google o con tu correo y contraseña para registrar tus
              mascotas, generar su código QR directo a la ficha, configurar el collar NFC y
              consultar el mapa privado exacto de avistamientos.
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-6 py-3.5 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] transition-colors cursor-pointer"
              >
                Ingresar o crear cuenta
              </button>
            </div>
          </div>
          <div className="md:col-span-6 min-h-[260px] bg-[#F8EFE4] relative overflow-hidden">
            <SafeImage
              src="/src/assets/images/owner_reunion_moment_1798487639877.jpg"
              alt="Propietaria feliz abrazando a su perro con HUELLITAS"
              className="w-full h-full object-cover md:absolute md:inset-0 huellitas-img-kenburns"
            />
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-5 md:px-8 py-8 md:py-12 pb-24">
      <ReunionPawBurst active={celebrating} />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 mb-8">
        <div>
          <p className="text-xs font-medium text-[#14857C] mb-1">
            Panel privado del propietario · HUELLITAS
          </p>
          <h1 className="font-display text-3xl md:text-4xl font-semibold text-[#0E6E68]">
            Hola, {(displayName || user.displayName || 'familia').split(' ')[0]}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingPet(null);
            setFormOpen(true);
          }}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Registrar mi mascota</span>
        </button>
      </div>

      {/* Email verification reminder for newly created Email/Password accounts */}
      {!emailVerified && (
        <div className="mb-6 rounded-2xl border border-[#F4B8AE] bg-[#FFF0EC] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs sm:text-sm text-[#8F2C20] leading-relaxed">
            <p className="font-semibold mb-0.5">Confirmá tu correo electrónico ({user.email})</p>
            <p className="text-xs text-[#8F2C20]/90">
              Para proteger tu privacidad y guardar tus mascotas, abrí el enlace que enviamos a
              tu casilla y luego tocá «Ya confirmé mi correo».
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={checkingVerification}
              onClick={async () => {
                setCheckingVerification(true);
                try {
                  await onRefreshUser();
                } finally {
                  setCheckingVerification(false);
                }
              }}
              className="px-3.5 py-2 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] disabled:opacity-60 cursor-pointer"
            >
              {checkingVerification ? 'Verificando...' : 'Ya confirmé mi correo'}
            </button>
            <button
              type="button"
              disabled={sendingVerification}
              onClick={async () => {
                setSendingVerification(true);
                try {
                  await resendVerificationEmail(user);
                  onNotify('Reenviamos el correo de verificación a tu casilla.', 'success');
                } catch {
                  onNotify(
                    'No pudimos reenviar el correo en este momento. Intentá en unos minutos.',
                    'warning'
                  );
                } finally {
                  setSendingVerification(false);
                }
              }}
              className="px-3.5 py-2 rounded-xl border border-[#F4B8AE] bg-white text-[#8F2C20] text-xs font-medium hover:bg-[#FDF6EA] disabled:opacity-60 cursor-pointer"
            >
              {sendingVerification ? 'Enviando...' : 'Reenviar correo'}
            </button>
          </div>
        </div>
      )}

      {/* Metrics Strip (unboxed, clean hairline dividers, tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Mascotas registradas', value: pets.length },
          { label: 'Alertas activas', value: lostCount, alert: lostCount > 0 },
          { label: 'Avistamientos sin leer', value: unreadCount, alert: unreadCount > 0 },
          { label: 'Grabaciones NFC', value: totalNfcWrites },
        ].map((metric) => (
          <div
            key={metric.label}
            className="rounded-2xl bg-white border border-[#E8D9C8] px-5 py-4"
          >
            <p className="text-xs text-[#63564E] mb-1">{metric.label}</p>
            <p
              className={`font-display text-2xl md:text-3xl font-semibold tabular-nums ${
                metric.alert ? 'text-[#D44A3A]' : 'text-[#0E6E68]'
              }`}
            >
              {metric.value}
            </p>
          </div>
        ))}
      </div>

      {/* Owner Tabs */}
      <div className="no-print flex flex-wrap items-center justify-center sm:justify-start gap-1 p-1.5 rounded-2xl bg-[#F8EFE4] border border-[#E8D9C8] w-full sm:w-fit mx-auto sm:mx-0 mb-8">
        {(
          [
            { id: 'pets', label: 'Mis mascotas' },
            { id: 'medical', label: 'Historial médico' },
            {
              id: 'sightings',
              label: unreadCount > 0 ? `Mapa y avisos (${unreadCount})` : 'Mapa y avisos',
            },
            {
              id: 'community',
              label:
                lostAlerts.length + communityEvents.length > 0
                  ? `Red alertas (${lostAlerts.length + communityEvents.length})`
                  : 'Red alertas',
            },
            {
              id: 'chats',
              label: unreadChatsCount > 0 ? `Chats (${unreadChatsCount})` : 'Chats',
            },
            { id: 'profile', label: 'Mi perfil' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`relative px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id ? 'text-[#0E6E68]' : 'text-[#63564E] hover:text-[#0E6E68]'
            }`}
          >
            {tab === item.id && (
              <motion.span
                layoutId="owner-tab-bg"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-xl bg-white shadow-sm"
              />
            )}
            <span className="relative z-10">{item.label}</span>
          </button>
        ))}
      </div>

      {/* TAB CONTENT */}
      <AnimatePresence mode="wait">
        {tab === 'pets' && (
          <motion.div
            key="owner-pets"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
          >
            {loadingPets ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-80 rounded-3xl bg-[#F8EFE4]/70 border border-[#E8D9C8] animate-pulse"
                  />
                ))}
              </div>
            ) : pets.length === 0 ? (
              <div className="rounded-[2rem] bg-white border border-[#E8D9C8] p-10 md:p-14 text-center">
                <div className="w-16 h-16 mx-auto rounded-3xl bg-[#E0F4F1] text-[#0E6E68] flex items-center justify-center mb-5">
                  <PawMark className="w-8 h-8" />
                </div>
                <h2 className="font-display text-2xl font-semibold text-[#0E6E68] mb-2">
                  Todavía no registraste mascotas
                </h2>
                <p className="text-sm text-[#63564E] max-w-md mx-auto mb-7">
                  Creá la primera ficha en HUELLITAS para obtener su código único, código QR y
                  enlace listo para grabar en su collar NFC.
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPet(null);
                      setFormOpen(true);
                    }}
                    className="px-6 py-3 rounded-2xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] cursor-pointer"
                  >
                    Registrar mi primera mascota
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateQuickSample()}
                    className="px-5 py-3 rounded-2xl border border-[#E8D9C8] bg-[#FFFBF6] text-[#0E6E68] text-sm font-medium hover:bg-[#F8EFE4] cursor-pointer"
                  >
                    Crear ejemplo rápido (Milo)
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {pets.map((pet) => (
                  <motion.article
                    key={pet.petCode}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="group rounded-3xl overflow-hidden bg-white border border-[#E8D9C8] flex flex-col"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#F8EFE4] relative">
                      <SafeImage
                        src={pet.photoUrl}
                        alt={`Fotografía de ${pet.name}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                        fallbackLabel={pet.name}
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-baseline justify-between gap-2 mb-1">
                          <h3 className="font-display text-2xl font-semibold text-[#0E6E68] truncate">
                            {pet.name}
                          </h3>
                          <span
                            className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                              pet.status === 'lost' ? 'text-[#D44A3A]' : 'text-[#14857C]'
                            }`}
                          >
                            {PET_STATUS_LABELS[pet.status]}
                          </span>
                        </div>
                        <p className="text-xs text-[#63564E] mb-2">
                          {SPECIES_LABELS[pet.species]} · {SIZE_LABELS[pet.size]}
                          {pet.breed ? ` · ${pet.breed}` : ''}
                        </p>
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#FFFBF6] border border-[#F8EFE4] px-3 py-2">
                          <div>
                            <p className="text-[10px] text-[#63564E] flex items-center gap-1.5">
                              <span>Código para el collar</span>
                              {collarCodesMap[pet.petCode]?.qrActivated && (
                                <span className="text-[#14857C] font-semibold">· QR activo</span>
                              )}
                            </p>
                            <p className="font-mono text-sm font-semibold text-[#0E6E68] tracking-wide">
                              {pet.petCode}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(pet.petCode).then(
                                () => onNotify(`Código ${pet.petCode} copiado.`, 'success'),
                                () => onNotify(`Código del collar: ${pet.petCode}`, 'info')
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#E0F4F1] text-[#0E6E68] text-[11px] font-medium hover:bg-[#BCE6DF] transition-colors cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copiar</span>
                          </button>
                        </div>
                      </div>

                      {/* Status Selector */}
                      <div className="space-y-3">
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F8EFE4]">
                          {(['safe', 'lost', 'reunited'] as PetStatus[]).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => void handleUpdateStatus(pet, st)}
                              className={`py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                                pet.status === st
                                  ? st === 'lost'
                                    ? 'bg-[#D44A3A] text-white'
                                    : 'bg-[#0E6E68] text-white'
                                  : 'text-[#63564E] hover:text-[#0E6E68]'
                              }`}
                            >
                              {PET_STATUS_LABELS[st]}
                            </button>
                          ))}
                        </div>

                        {/* Resolve active map events button ("Llegó a casa") */}
                        {(activeSightingsByPet.get(pet.petCode) || 0) > 0 && (
                          <button
                            type="button"
                            disabled={resolvingPetCode === pet.petCode}
                            onClick={() => void handleResolvePetEvents(pet)}
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            <Home className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {resolvingPetCode === pet.petCode
                                ? 'Retirando del mapa...'
                                : `Llegó a casa · Quitar del mapa (${activeSightingsByPet.get(pet.petCode)})`}
                            </span>
                          </button>
                        )}

                        {/* Actions */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setNfcPet(pet)}
                            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#E0F4F1] text-[#0E6E68] text-xs font-medium hover:bg-[#BCE6DF] cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>NFC y QR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSimulateScan(pet.petCode, 'qr')}
                            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-[#E8D9C8] text-[#0E6E68] text-xs font-medium hover:bg-[#F8EFE4] cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Ver ficha</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setMedicalPetCode(pet.petCode);
                            setTab('medical');
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#FFFBF6] border border-[#0E6E68]/30 text-[#0E6E68] text-xs font-semibold hover:bg-[#E0F4F1]/60 transition-colors cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5 text-[#D44A3A]" />
                          <span>Historial médico de {pet.name}</span>
                        </button>

                        <div className="flex items-center justify-between pt-3 border-t border-[#F8EFE4] text-xs">
                          <button
                            type="button"
                            onClick={() => void handleToggleAlerts(pet)}
                            className="inline-flex items-center gap-1.5 text-[#63564E] hover:text-[#0E6E68] cursor-pointer"
                          >
                            {pet.alertsEnabled ? (
                              <>
                                <Bell className="w-3.5 h-3.5 text-[#0E6E68]" />
                                <span>Avisos activos</span>
                              </>
                            ) : (
                              <>
                                <BellOff className="w-3.5 h-3.5 text-[#D44A3A]" />
                                <span>Avisos pausados</span>
                              </>
                            )}
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPet(pet);
                                setFormOpen(true);
                              }}
                              aria-label={`Editar ${pet.name}`}
                              className="p-2 rounded-lg text-[#63564E] hover:bg-[#F8EFE4] hover:text-[#0E6E68] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePet(pet)}
                              aria-label={`Eliminar ${pet.name}`}
                              className="p-2 rounded-lg text-[#63564E] hover:bg-[#FFF0EC] hover:text-[#B33628] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.article>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {tab === 'sightings' && (
          <motion.div
            key="owner-sightings"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <div className="lg:col-span-7 bg-white border border-[#E8D9C8] rounded-[2rem] p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#0E6E68]">
                    Mapa privado exacto
                  </h2>
                  <p className="text-xs text-[#63564E]">
                    Solo visible para vos. Incluye ubicación exacta del hogar y cada escaneo GPS.
                  </p>
                </div>
                {pets.length > 0 && (
                  <select
                    value={selectedPetFilter}
                    onChange={(e) => setSelectedPetFilter(e.target.value)}
                    aria-label="Filtrar por mascota"
                    className="h-9 px-3 rounded-xl border border-[#E8D9C8] bg-[#FFFBF6] text-xs text-[#0E6E68]"
                  >
                    <option value="all">Todas las mascotas</option>
                    {pets.map((p) => (
                      <option key={p.petCode} value={p.petCode}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <HuellitasMap
                center={
                  filteredSightings[0]
                    ? { lat: filteredSightings[0].exactLat, lng: filteredSightings[0].exactLng }
                    : pets[0]
                    ? {
                        lat: petPrivates[pets[0].petCode]?.exactHomeLat ?? pets[0].approxLat,
                        lng: petPrivates[pets[0].petCode]?.exactHomeLng ?? pets[0].approxLng,
                      }
                    : DEFAULT_MAP_CENTER
                }
                zoom={14}
                mode="private"
                markers={privateMapMarkers}
                selectedId={selectedSightingId}
                onSelectMarker={(id) => setSelectedSightingId(id)}
                heightClass="h-[380px]"
              />
            </div>

            <div className="lg:col-span-5 bg-white border border-[#E8D9C8] rounded-[2rem] p-6 flex flex-col max-h-[540px]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="font-display text-xl font-semibold text-[#0E6E68]">
                  Avistamientos
                </h3>
                <div className="flex items-center gap-1 p-0.5 rounded-xl bg-[#F8EFE4] border border-[#E8D9C8]">
                  <button
                    type="button"
                    onClick={() => setSightingFilter('active')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      sightingFilter === 'active'
                        ? 'bg-white text-[#0E6E68] shadow-sm'
                        : 'text-[#63564E]'
                    }`}
                  >
                    En el mapa ({activeSightingsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSightingFilter('resolved')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                      sightingFilter === 'resolved'
                        ? 'bg-white text-[#0E6E68] shadow-sm'
                        : 'text-[#63564E]'
                    }`}
                  >
                    Resueltos
                  </button>
                </div>
              </div>

              {sightingFilter === 'active' &&
                selectedPetFilter !== 'all' &&
                (activeSightingsByPet.get(selectedPetFilter) || 0) > 0 && (
                  <button
                    type="button"
                    disabled={resolvingPetCode === selectedPetFilter}
                    onClick={() => {
                      const targetPet = pets.find((p) => p.petCode === selectedPetFilter);
                      if (targetPet) void handleResolvePetEvents(targetPet);
                    }}
                    className="mb-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-xs font-medium hover:bg-[#0A5652] disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Llegó a casa · Quitar todos del mapa</span>
                  </button>
                )}

              {filteredSightings.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
                  <MapPin className="w-8 h-8 text-[#14857C]/60 mb-3" />
                  <p className="text-sm font-medium text-[#0E6E68] mb-1">
                    {sightingFilter === 'active'
                      ? 'Sin eventos activos en el mapa'
                      : 'Todavía no hay eventos resueltos'}
                  </p>
                  <p className="text-xs text-[#63564E] max-w-xs">
                    {sightingFilter === 'active'
                      ? 'Cuando alguien escanee el collar y acepte el permiso GPS, quedará fijado aquí hasta que confirmes «Llegó a casa».'
                      : 'Los avistamientos retirados del mapa quedarán guardados aquí como referencia.'}
                  </p>
                </div>
              ) : (
                <ul className="space-y-3 overflow-y-auto pr-1">
                  {filteredSightings.map((s) => {
                    const wa = sanitizePhoneForWhatsApp(s.finderPhone);
                    const isActive = s.active !== false;
                    return (
                      <li
                        key={s.id}
                        onClick={() => {
                          setSelectedSightingId(s.id);
                          void handleMarkSightingRead(s);
                        }}
                        className={`rounded-2xl border p-4 transition-colors cursor-pointer ${
                          selectedSightingId === s.id
                            ? 'border-[#0E6E68] bg-[#E0F4F1]/45'
                            : !s.isRead && isActive
                            ? 'border-[#F4B8AE] bg-[#FFF0EC]/55'
                            : 'border-[#F8EFE4] bg-[#FFFBF6]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-1">
                          <span className="text-sm font-semibold text-[#0E6E68]">
                            {s.petName}
                            {!isActive && (
                              <span className="ml-2 text-[11px] font-medium text-[#14857C]">
                                · En casa
                              </span>
                            )}
                            {isActive && !s.isRead && (
                              <span className="ml-2 text-[11px] font-medium text-[#D44A3A]">
                                · Nuevo
                              </span>
                            )}
                          </span>
                          <span className="text-[11px] text-[#63564E] whitespace-nowrap">
                            {formatRelativeDate(s.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-[#26201D] leading-relaxed mb-2">
                          {s.finderMessage || 'Avistamiento automático mediante GPS.'}
                        </p>
                        {getSightingAddress(s) && (
                          <p className="flex items-start gap-1.5 text-[11px] font-medium text-[#0E6E68] mb-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#D44A3A] shrink-0 mt-0.5" />
                            <span>{getSightingAddress(s)}</span>
                          </p>
                        )}
                        <p className="font-mono text-[10px] text-[#63564E] tabular-nums mb-2">
                          {s.exactLat.toFixed(6)}, {s.exactLng.toFixed(6)} · ±{Math.round(s.accuracyMeters)}m ({getAccuracyLabel(s.accuracyMeters)}) · {s.source.toUpperCase()}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8D9C8]/70">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {s.finderPhone && (
                              <>
                                <a
                                  href={`tel:${s.finderPhone}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 text-[#0E6E68] font-medium hover:underline"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>{s.finderName || 'Llamar'}</span>
                                </a>
                                {wa && (
                                  <a
                                    href={`https://wa.me/${wa}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 text-[#14857C] font-medium hover:underline"
                                  >
                                    <MessageCircle className="w-3 h-3" />
                                    <span>WhatsApp</span>
                                  </a>
                                )}
                              </>
                            )}
                            {isActive && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleResolveSingleSighting(s);
                                }}
                                className="inline-flex items-center gap-1 text-[#0E6E68] font-medium hover:text-[#14857C] cursor-pointer"
                              >
                                <Home className="w-3 h-3" />
                                <span>Llegó a casa</span>
                              </button>
                            )}
                            {!s.isRead && isActive && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleMarkSightingRead(s);
                                }}
                                className="inline-flex items-center gap-1 text-[#14857C] hover:text-[#0E6E68] cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Leído</span>
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteSighting(s);
                            }}
                            aria-label="Eliminar avistamiento"
                            className="p-1.5 text-[#63564E] hover:text-[#B33628] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        )}

        {tab === 'medical' && (
          <motion.div
            key="owner-medical"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
          >
            <MedicalHistoryPanel
              uid={user.uid}
              emailVerified={emailVerified}
              pets={pets}
              petPrivates={petPrivates}
              selectedPetCode={medicalPetCode}
              onSelectPetCode={setMedicalPetCode}
              onRegisterPet={() => {
                setEditingPet(null);
                setFormOpen(true);
              }}
              onNotify={onNotify}
            />
          </motion.div>
        )}

        {tab === 'community' && (
          <motion.div
            key="owner-community"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
          >
            <CommunityAlertsMap
              lostPets={lostAlerts}
              loading={loadingLostAlerts}
              communityEvents={communityEvents}
              loadingEvents={loadingCommunityEvents}
              isSignedIn={Boolean(user)}
              emailVerified={emailVerified}
              currentUserUid={user.uid}
              currentUserName={displayName || user.displayName || ''}
              isAdmin={isAdmin}
              onOpenPetCard={(code) => onSimulateScan(code, 'qr')}
              onNotify={onNotify}
              compact
            />
          </motion.div>
        )}

        {tab === 'chats' && (
          <motion.div
            key="owner-chats"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
          >
            <OwnerChatInbox
              threads={chatThreads}
              uid={user.uid}
              emailVerified={emailVerified}
              onNotify={onNotify}
            />
          </motion.div>
        )}

        {tab === 'profile' && (
          <motion.div
            key="owner-profile"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="max-w-xl bg-white border border-[#E8D9C8] rounded-[2rem] p-7 space-y-6"
          >
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#0E6E68] mb-1">
                Tu cuenta de propietario
              </h2>
              <p className="text-xs text-[#63564E]">{profile?.email || user.email}</p>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                  Nombre visible
                </label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.displayName}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-11 px-4 rounded-xl border border-[#DCC7B0] bg-[#FFFBF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0E6E68] mb-1">
                  Teléfono privado principal
                </label>
                <input
                  type="tel"
                  maxLength={FIELD_LIMITS.phone}
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="+54 9 11 ..."
                  className="w-full h-11 px-4 rounded-xl border border-[#DCC7B0] bg-[#FFFBF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#0E6E68]/20"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm text-[#26201D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => setNotificationsEnabled(e.target.checked)}
                  className="rounded border-[#0E6E68]"
                />
                <span>Recibir avisos de avistamientos en HUELLITAS</span>
              </label>

              <button
                type="submit"
                disabled={savingProfile}
                className="px-6 py-2.5 rounded-xl bg-[#0E6E68] text-[#FFFBF6] text-sm font-medium hover:bg-[#0A5652] disabled:opacity-60 cursor-pointer"
              >
                {savingProfile ? 'Guardando...' : 'Guardar perfil'}
              </button>
            </form>

            <div className="pt-5 border-t border-[#F8EFE4]">
              <MembershipCard onNotify={onNotify} />
            </div>

            <div className="pt-5 border-t border-[#F8EFE4] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#63564E]">
                <ShieldCheck className="w-4 h-4 text-[#14857C]" />
                <span>Tus datos privados están aislados con reglas seguras.</span>
              </div>
              <PWAInstallButton compact />
            </div>

            <div className="pt-4 border-t border-[#F8EFE4]">
              <button
                type="button"
                onClick={() => void logOut()}
                className="inline-flex items-center gap-2 text-sm text-[#B33628] hover:underline cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals */}
      <PetFormModal
        open={formOpen}
        ownerId={user.uid}
        defaultContactName={displayName || user.displayName || ''}
        defaultContactPhone={ownerPhone}
        defaultContactEmail={user.email || ''}
        editingPet={editingPet}
        editingPrivate={editingPet ? petPrivates[editingPet.petCode] || null : null}
        usedPetCodes={usedPetCodes}
        onClose={() => {
          setFormOpen(false);
          setEditingPet(null);
        }}
        onSave={handleSavePet}
        onNotify={onNotify}
      />

      <NfcQrModal
        pet={nfcPet}
        currentUserUid={user.uid}
        emailVerified={emailVerified}
        collarCodeRecord={nfcPet ? collarCodesMap[nfcPet.petCode] || null : null}
        collarCodesLoaded={collarCodesLoaded}
        onClose={() => setNfcPet(null)}
        onActivateQr={handleActivateQr}
        onNfcWritten={handleIncrementNfcWrite}
        onSimulateScan={onSimulateScan}
        onSimulateNfcEntry={onSimulateNfcEntry}
        onNotify={onNotify}
      />

      {/* In-app Delete Confirmation Modal (never window.confirm) */}
      <AnimatePresence>
        {confirmDeletePet && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
            onClick={() => setConfirmDeletePet(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-[#FFFBF6] border border-[#E8D9C8] p-6 shadow-xl"
            >
              <h3 className="font-display text-xl font-semibold text-[#0E6E68] mb-2">
                Eliminar a {confirmDeletePet.name}
              </h3>
              <p className="text-sm text-[#63564E] leading-relaxed mb-6">
                Se borrará su ficha pública NFC y su información privada. Esta acción no se
                puede deshacer.
              </p>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeletePet(null)}
                  className="px-4 py-2 rounded-xl border border-[#E8D9C8] bg-white text-sm text-[#63564E] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDeletePet()}
                  className="px-4 py-2 rounded-xl bg-[#B33628] text-white text-sm font-medium hover:bg-[#7C2D12] cursor-pointer"
                >
                  Eliminar registro
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
