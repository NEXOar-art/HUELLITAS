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
} as const;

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
];
