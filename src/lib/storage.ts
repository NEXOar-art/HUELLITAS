import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from './firebase';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export async function uploadPetPhoto(
  file: File,
  ownerId: string,
  petCode: string
): Promise<{ url: string } | { error: string }> {
  if (!file.type.startsWith('image/')) {
    return { error: 'Seleccioná un archivo de imagen válido (JPG, PNG o WebP).' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { error: 'La imagen supera los 5 MB. Elegí una fotografía más liviana.' };
  }

  try {
    const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'jpg';
    const safePath = `pets/${ownerId}/${petCode}_${Date.now()}.${ext}`;
    const storageRef = ref(storage, safePath);
    const snapshot = await uploadBytes(storageRef, file, {
      contentType: file.type,
    });
    const url = await getDownloadURL(snapshot.ref);
    return { url };
  } catch (err) {
    console.warn('Firebase Storage upload unavailable:', err);
    return {
      error:
        'Firebase Storage no está disponible en este momento. Podés elegir una fotografía de la galería o pegar una URL HTTPS.',
    };
  }
}
