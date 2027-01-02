import { Timestamp } from 'firebase/firestore';

export type PetSpecies = 'perro' | 'gato' | 'otro';
export type PetSize = 'pequeño' | 'mediano' | 'grande';
export type PetStatus = 'safe' | 'lost' | 'reunited';
export type SightingSource = 'nfc' | 'qr' | 'web';

export type AppView =
  | 'landing'
  | 'owner'
  | 'finder'
  | 'pet'
  | 'admin';

export interface CollarCode {
  code: string;
  serial: number;
  petCode: string;
  ownerId: string;
  status: 'used';
  claimedAt?: Timestamp | null;
  qrActivated?: boolean;
  qrActivatedAt?: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  notificationsEnabled: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Pet {
  petCode: string;
  ownerId: string;
  name: string;
  species: PetSpecies;
  breed: string;
  age: string;
  color: string;
  size: PetSize;
  traits: string;
  careNotes: string;
  photoUrl: string;
  publicContactName: string;
  publicContactPhone: string;
  publicContactEmail: string;
  shareContactPublicly: boolean;
  status: PetStatus;
  alertsEnabled: boolean;
  approxAreaName: string;
  approxLat: number;
  approxLng: number;
  rewardNote: string;
  nfcWritesCount: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PetPrivate {
  petCode: string;
  ownerId: string;
  exactHomeAddress: string;
  exactHomeLat: number;
  exactHomeLng: number;
  microchipId: string;
  vetName: string;
  vetPhone: string;
  privateNotes: string;
  updatedAt?: Timestamp | null;
}

export interface PublicSighting {
  id: string;
  petCode: string;
  approxLat: number;
  approxLng: number;
  zoneLabel: string;
  source: SightingSource;
  finderNote: string;
  active?: boolean;
  createdAt?: Timestamp | null;
}

export interface PrivateSighting {
  id: string;
  petCode: string;
  petName: string;
  ownerId: string;
  exactLat: number;
  exactLng: number;
  accuracyMeters: number;
  zoneLabel: string;
  source: SightingSource;
  finderName: string;
  finderPhone: string;
  finderMessage: string;
  isRead: boolean;
  active?: boolean;
  createdAt?: Timestamp | null;
}

export type ChatSenderRole = 'finder' | 'owner';

export interface PrivateChatThread {
  id: string;
  threadId: string;
  petCode: string;
  petName: string;
  ownerId: string;
  finderName: string;
  lastMessagePreview: string;
  lastSenderRole: ChatSenderRole;
  hasLocation: boolean;
  hasPhoto: boolean;
  unreadForOwner: number;
  unreadForFinder: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface PrivateChatMessage {
  id: string;
  threadId: string;
  petCode: string;
  ownerId: string;
  senderRole: ChatSenderRole;
  senderName: string;
  text: string;
  hasPhoto: boolean;
  photoId: string;
  hasLocation: boolean;
  lat: number;
  lng: number;
  accuracyMeters: number;
  addressLabel: string;
  createdAt?: Timestamp | null;
}

export type MedicalCategory =
  | 'consulta'
  | 'vacunacion'
  | 'desparasitacion'
  | 'cirugia'
  | 'estudio'
  | 'urgencia'
  | 'control'
  | 'medicacion'
  | 'estetica'
  | 'otro';

export interface MedicalRecord {
  id: string;
  petCode: string;
  petName: string;
  petSpecies: PetSpecies;
  ownerId: string;
  category: MedicalCategory;
  title: string;
  visitDate: string; // YYYY-MM-DD
  visitTime: string; // HH:mm
  vetClinic: string;
  professionalName: string;
  professionalLicense: string;
  diagnosis: string;
  treatment: string;
  weightKg: number;
  nextVisitDate: string; // '' or YYYY-MM-DD
  costArs: number;
  notes: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type CommunityEventType = 'perro_perdido' | 'gato_perdido' | 'otra_mascota';

export interface CommunityEvent {
  id: string;
  eventType: CommunityEventType;
  species: PetSpecies;
  label: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  addressLabel: string;
  note: string;
  hasPhoto: boolean;
  photoId: string;
  reporterUid: string;
  reporterName: string;
  active: boolean;
  createdAt?: Timestamp | null;
}

export const OTHER_PET_QUICK_LABELS = [
  'Lorito / Ave perdida',
  'Tortuga perdida',
  'Conejo perdido',
  'Cobayo / Hámster perdido',
  'Hurón perdido',
  'Otra mascota perdida',
] as const;

export type AdInquiryStatus = 'new' | 'contacted' | 'archived';

export interface AdInquiry {
  id: string;
  businessName: string;
  whatsapp: string;
  idea: string;
  status: AdInquiryStatus;
  reporterUid: string;
  createdAt?: Timestamp | null;
}

// Validation limits synced verbatim with firebase-blueprint.json & firestore.rules
export const FIELD_LIMITS = {
  displayName: 80,
  email: 120,
  phone: 40,
  petCodeMin: 4,
  petCodeMax: 32,
  petName: 60,
  breed: 60,
  age: 30,
  color: 60,
  traits: 400,
  careNotes: 500,
  photoUrl: 500,
  publicContactName: 80,
  publicContactPhone: 40,
  publicContactEmail: 120,
  approxAreaName: 100,
  rewardNote: 160,
  exactHomeAddress: 200,
  microchipId: 60,
  vetName: 100,
  vetPhone: 40,
  privateNotes: 500,
  zoneLabel: 100,
  finderNote: 300,
  finderName: 80,
  finderPhone: 40,
  finderMessage: 400,
  chatText: 800,
  chatPreview: 180,
  addressLabel: 200,
  chatPhotoDataUrl: 200000,
  medTitle: 120,
  medVetClinic: 120,
  medProfessionalName: 100,
  medProfessionalLicense: 40,
  medDiagnosis: 500,
  medTreatment: 500,
  medNotes: 600,
  communityEventLabel: 40,
  communityEventNote: 240,
  communityReporterName: 60,
  adBusinessName: 100,
  adWhatsapp: 40,
  adIdea: 1000,
} as const;

export const MEDICAL_DATE_REGEX = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const MEDICAL_TIME_REGEX = /^[0-9]{2}:[0-9]{2}$/;

export const MEDICAL_CATEGORY_LABELS: Record<MedicalCategory, string> = {
  consulta: 'Consulta clínica',
  vacunacion: 'Vacunación',
  desparasitacion: 'Desparasitación',
  cirugia: 'Cirugía / Intervención',
  estudio: 'Estudio / Análisis',
  urgencia: 'Urgencia',
  control: 'Control preventivo',
  medicacion: 'Medicación',
  estetica: 'Baño / Estética',
  otro: 'Otro',
};

export const MEDICAL_QUICK_PRESETS: Record<
  PetSpecies,
  Array<{ category: MedicalCategory; title: string; treatmentHint: string }>
> = {
  perro: [
    { category: 'vacunacion', title: 'Vacuna Séxtuple / Quíntuple', treatmentHint: 'Refuerzo anual según libreta sanitaria.' },
    { category: 'vacunacion', title: 'Vacuna Antirrábica', treatmentHint: 'Dosis anual obligatoria.' },
    { category: 'desparasitacion', title: 'Desparasitación interna y externa', treatmentHint: 'Comprimido antiparasitario + pipeta/collar.' },
    { category: 'control', title: 'Control clínico general', treatmentHint: 'Peso, auscultación, dientes y control de oídos.' },
    { category: 'estudio', title: 'Análisis de sangre completo', treatmentHint: 'Hemograma y perfil bioquímico de control.' },
  ],
  gato: [
    { category: 'vacunacion', title: 'Vacuna Triple Felina', treatmentHint: 'Refuerzo anual (rinotraqueitis, calicivirus, panleucopenia).' },
    { category: 'vacunacion', title: 'Vacuna Antirrábica', treatmentHint: 'Dosis anual obligatoria.' },
    { category: 'vacunacion', title: 'Vacuna Leucemia Felina (FeLV)', treatmentHint: 'Test previo y aplicación según criterio veterinario.' },
    { category: 'desparasitacion', title: 'Desparasitación interna y pipeta', treatmentHint: 'Antiparasitario apto para felinos según peso.' },
    { category: 'control', title: 'Control renal y clínico', treatmentHint: 'Peso, hidratación, encías y evaluación urinaria.' },
  ],
  otro: [
    { category: 'consulta', title: 'Consulta general', treatmentHint: 'Evaluación clínica y recomendaciones.' },
    { category: 'control', title: 'Control de peso y nutrición', treatmentHint: 'Ajuste de dieta y cuidados diarios.' },
    { category: 'desparasitacion', title: 'Desparasitación preventiva', treatmentHint: 'Tratamiento acorde a la especie.' },
  ],
};

export const PET_CODE_REGEX = /^[A-Z0-9-]+$/;

export const PET_STATUS_LABELS: Record<PetStatus, string> = {
  safe: 'En casa',
  lost: 'Perdida',
  reunited: 'Reencontrada',
};

export const SPECIES_LABELS: Record<PetSpecies, string> = {
  perro: 'Perro',
  gato: 'Gato',
  otro: 'Otra mascota',
};

export const SIZE_LABELS: Record<PetSize, string> = {
  pequeño: 'Pequeño',
  mediano: 'Mediano',
  grande: 'Grande',
};

export const CURATED_PHOTOS = [
  {
    id: 'golden',
    label: 'Golden con collar verde',
    url: '/src/assets/images/hero_huellitas_pet_1798487640443.jpg',
    species: 'perro' as PetSpecies,
  },
  {
    id: 'cat',
    label: 'Gato atigrado con medalla',
    url: '/src/assets/images/cat_smart_collar_1798487640362.jpg',
    species: 'gato' as PetSpecies,
  },
  {
    id: 'parrot-family',
    label: 'Lorito con su familia',
    url: '/src/assets/images/family_parrot_pet_1798849871498.jpg',
    species: 'otro' as PetSpecies,
  },
  {
    id: 'turtle-family',
    label: 'Tortuga con su familia',
    url: '/src/assets/images/family_turtle_garden_1798849872119.jpg',
    species: 'otro' as PetSpecies,
  },
  {
    id: 'rabbit-family',
    label: 'Conejo con su familia',
    url: '/src/assets/images/family_rabbit_home_1798849872504.jpg',
    species: 'otro' as PetSpecies,
  },
  {
    id: 'park-dog',
    label: 'Perro mestizo en parque',
    url: '/src/assets/images/finder_collar_scan_1798487639448.jpg',
    species: 'perro' as PetSpecies,
  },
  {
    id: 'reunion',
    label: 'Reencuentro feliz',
    url: '/src/assets/images/owner_reunion_moment_1798487639877.jpg',
    species: 'perro' as PetSpecies,
  },
  {
    id: 'cat-family',
    label: 'Gato con su dueña',
    url: '/src/assets/images/cat_owner_reunion_1798598278176.jpg',
    species: 'gato' as PetSpecies,
  },
];
