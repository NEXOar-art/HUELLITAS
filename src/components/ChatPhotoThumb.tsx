import { ImageIcon, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCachedChatPhoto, resolveChatPhotoUrl } from '../lib/storage';

interface ChatPhotoThumbProps {
  photoId: string;
  alt?: string;
  localPreviewUrl?: string;
}

export function ChatPhotoThumb({
  photoId,
  alt = 'Foto enviada en el chat privado',
  localPreviewUrl,
}: ChatPhotoThumbProps) {
  const [src, setSrc] = useState<string>(() => localPreviewUrl || getCachedChatPhoto(photoId));
  const [loading, setLoading] = useState(!src && Boolean(photoId));
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (localPreviewUrl) {
      setSrc(localPreviewUrl);
      setLoading(false);
      return;
    }
    const cached = getCachedChatPhoto(photoId);
    if (cached) {
      setSrc(cached);
      setLoading(false);
      return;
    }
    if (!photoId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void resolveChatPhotoUrl(photoId).then((url) => {
      if (!cancelled) {
        setSrc(url);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [photoId, localPreviewUrl]);

  if (loading) {
    return (
      <div className="w-48 h-36 rounded-xl bg-black/10 animate-pulse flex items-center justify-center">
        <ImageIcon className="w-5 h-5 opacity-40" />
      </div>
    );
  }

  if (!src) {
    return (
      <div className="w-48 h-24 rounded-xl bg-black/10 flex items-center justify-center text-[11px] opacity-80 gap-1.5">
        <ImageIcon className="w-4 h-4" />
        <span>Foto no disponible</span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setLightboxOpen(true)}
        className="block rounded-xl overflow-hidden border border-black/10 max-w-[220px] cursor-zoom-in"
      >
        <img
          src={src}
          alt={alt}
          className="w-full max-h-52 object-cover hover:scale-[1.02] transition-transform"
        />
      </button>

      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#26201D]/90 flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Cerrar foto"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={src}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
