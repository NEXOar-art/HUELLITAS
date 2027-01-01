import { doc, getDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 195000;
export const PET_PHOTO_DOC_PREFIX = 'huellitas-photo:';

function enforceDataUrlLimit(sourceCanvas: HTMLCanvasElement, initialQuality: number): string {
  let canvas = sourceCanvas;
  let quality = initialQuality;
  let result = canvas.toDataURL('image/jpeg', quality);

  for (let attempt = 0; attempt < 6 && result.length > MAX_DATA_URL_LENGTH; attempt++) {
    quality = Math.max(0.32, quality - 0.12);
    if (attempt >= 2) {
      const scaled = document.createElement('canvas');
      scaled.width = Math.max(120, Math.round(canvas.width * 0.72));
      scaled.height = Math.max(120, Math.round(canvas.height * 0.72));
      const sCtx = scaled.getContext('2d');
      if (sCtx) {
        sCtx.fillStyle = '#FFFBF6';
        sCtx.fillRect(0, 0, scaled.width, scaled.height);
        sCtx.drawImage(canvas, 0, 0, scaled.width, scaled.height);
        canvas = scaled;
      }
    }
    result = canvas.toDataURL('image/jpeg', quality);
  }

  return result;
}

export async function compressImageToDataUrl(
  file: File,
  maxDimension = 480,
  quality = 0.72
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la fotografía.'));
          return;
        }
        ctx.fillStyle = '#FFFBF6';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        resolve(enforceDataUrlLimit(canvas, quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface UploadPhotoSuccess {
  photoUrl: string;
  previewUrl: string;
  pendingDataUrl?: string;
  usedStorage: boolean;
}

export async function uploadPetPhoto(
  file: File,
  ownerId: string,
  petCode: string
): Promise<UploadPhotoSuccess | { error: string }> {
  if (!file.type.startsWith('image/')) {
    return { error: 'Seleccioná un archivo de imagen válido (JPG, PNG o WebP).' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { error: 'La imagen supera los 10 MB. Elegí una fotografía más liviana.' };
  }

  // First try Firebase Storage when enabled
  try {
    const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'jpg';
    const safePath = `pets/${ownerId}/${petCode}_${Date.now()}.${ext}`;
    const storageRef = ref(storage, safePath);
    const snapshot = await uploadBytes(storageRef, file, {
      contentType: file.type,
    });
    const url = await getDownloadURL(snapshot.ref);
    return { photoUrl: url, previewUrl: url, usedStorage: true };
  } catch {
    // Graceful fallback: compress image locally and save cleanly to /petPhotos/{petCode}
    try {
      const dataUrl = await compressImageToDataUrl(file);
      if (dataUrl.length > MAX_DATA_URL_LENGTH) {
        return { error: 'No pudimos comprimir la imagen lo suficiente. Probá otra foto.' };
      }
      return {
        photoUrl: `${PET_PHOTO_DOC_PREFIX}${petCode}`,
        previewUrl: dataUrl,
        pendingDataUrl: dataUrl,
        usedStorage: false,
      };
    } catch {
      return { error: 'No pudimos procesar la fotografía. Elegí otro archivo JPG o PNG.' };
    }
  }
}

export function isStoredPetPhotoRef(photoUrl?: string): boolean {
  return Boolean(photoUrl && photoUrl.startsWith(PET_PHOTO_DOC_PREFIX));
}

const photoCache = new Map<string, string>();

export async function resolvePetPhotoUrl(photoUrl?: string): Promise<string> {
  if (!photoUrl) return '';
  if (!isStoredPetPhotoRef(photoUrl)) return photoUrl;
  const petCode = photoUrl.slice(PET_PHOTO_DOC_PREFIX.length);
  if (!petCode) return '';
  const cached = photoCache.get(petCode);
  if (cached) return cached;
  try {
    const snap = await getDoc(doc(db, 'petPhotos', petCode));
    if (snap.exists()) {
      const dataUrl = String((snap.data() as { dataUrl?: string }).dataUrl || '');
      if (dataUrl) {
        photoCache.set(petCode, dataUrl);
        return dataUrl;
      }
    }
  } catch {
    // Return empty to trigger SafeImage fallback
  }
  return '';
}

export function cachePetPhoto(petCode: string, dataUrl: string): void {
  photoCache.set(petCode, dataUrl);
}

const chatPhotoCache = new Map<string, string>();

export function cacheChatPhoto(photoId: string, dataUrl: string): void {
  if (photoId && dataUrl) {
    chatPhotoCache.set(photoId, dataUrl);
  }
}

export function getCachedChatPhoto(photoId: string): string {
  return chatPhotoCache.get(photoId) || '';
}

export async function resolveChatPhotoUrl(photoId: string): Promise<string> {
  if (!photoId) return '';
  const cached = chatPhotoCache.get(photoId);
  if (cached) return cached;
  try {
    const snap = await getDoc(doc(db, 'chatPhotos', photoId));
    if (snap.exists()) {
      const dataUrl = String((snap.data() as { dataUrl?: string }).dataUrl || '');
      if (dataUrl) {
        chatPhotoCache.set(photoId, dataUrl);
        return dataUrl;
      }
    }
  } catch {
    // Graceful empty fallback if offline or denied
  }
  return '';
}

const communityPhotoCache = new Map<string, string>();

export function cacheCommunityPhoto(photoId: string, dataUrl: string): void {
  if (photoId && dataUrl) {
    communityPhotoCache.set(photoId, dataUrl);
  }
}

export function getCachedCommunityPhoto(photoId: string): string {
  return communityPhotoCache.get(photoId) || '';
}

export async function resolveCommunityPhotoUrl(photoId: string): Promise<string> {
  if (!photoId) return '';
  const cached = communityPhotoCache.get(photoId);
  if (cached) return cached;
  try {
    const snap = await getDoc(doc(db, 'communityEventPhotos', photoId));
    if (snap.exists()) {
      const dataUrl = String((snap.data() as { dataUrl?: string }).dataUrl || '');
      if (dataUrl) {
        communityPhotoCache.set(photoId, dataUrl);
        return dataUrl;
      }
    }
  } catch {
    // Graceful empty fallback if offline
  }
  return '';
}

export async function compressCanvasToJpegDataUrl(
  sourceCanvas: HTMLCanvasElement,
  maxDimension = 640,
  initialQuality = 0.72
): Promise<string> {
  const scale = Math.min(1, maxDimension / Math.max(sourceCanvas.width, sourceCanvas.height));
  const width = Math.max(1, Math.round(sourceCanvas.width * scale));
  const height = Math.max(1, Math.round(sourceCanvas.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo procesar la foto capturada.');
  ctx.fillStyle = '#FFFBF6';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(sourceCanvas, 0, 0, width, height);

  return enforceDataUrlLimit(canvas, initialQuality);
}
