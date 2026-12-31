import { doc, getDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = 195000;
export const PET_PHOTO_DOC_PREFIX = 'huellitas-photo:';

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

        let result = canvas.toDataURL('image/jpeg', quality);
        if (result.length > MAX_DATA_URL_LENGTH) {
          result = canvas.toDataURL('image/jpeg', 0.52);
        }
        if (result.length > MAX_DATA_URL_LENGTH) {
          const smallCanvas = document.createElement('canvas');
          smallCanvas.width = Math.max(1, Math.round(width * 0.7));
          smallCanvas.height = Math.max(1, Math.round(height * 0.7));
          const sCtx = smallCanvas.getContext('2d');
          sCtx?.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
          result = smallCanvas.toDataURL('image/jpeg', 0.55);
        }
        resolve(result);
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

  let result = canvas.toDataURL('image/jpeg', initialQuality);
  if (result.length > MAX_DATA_URL_LENGTH) {
    result = canvas.toDataURL('image/jpeg', 0.56);
  }
  if (result.length > MAX_DATA_URL_LENGTH) {
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(width * 0.7));
    small.height = Math.max(1, Math.round(height * 0.7));
    small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
    result = small.toDataURL('image/jpeg', 0.52);
  }
  return result;
}
