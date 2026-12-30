import { useEffect, useState } from 'react';
import { isStoredPetPhotoRef, resolvePetPhotoUrl } from '../lib/storage';
import { PawMark } from './PawMark';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
}: SafeImageProps) {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() =>
    src && !isStoredPetPhotoRef(src) ? src : ''
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!src) {
      setResolvedSrc('');
      return;
    }
    if (!isStoredPetPhotoRef(src)) {
      setResolvedSrc(src);
      return;
    }
    let cancelled = false;
    resolvePetPhotoUrl(src).then((url) => {
      if (!cancelled) {
        if (url) {
          setResolvedSrc(url);
        } else {
          setFailed(true);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#E0F4F1] via-[#F8EFE4] to-[#E8D9C8] text-[#0E6E68]/70 ${className}`}
        role="img"
        aria-label={alt}
      >
        <PawMark className="w-10 h-10 mb-2 opacity-60" />
        {fallbackLabel && (
          <span className="text-xs font-medium text-[#63564E] px-3 text-center truncate max-w-full">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
