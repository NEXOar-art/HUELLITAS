import { useState } from 'react';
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
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#E3ECE6] via-[#EFEAE0] to-[#E2DACB] text-[#173F35]/70 ${className}`}
        role="img"
        aria-label={alt}
      >
        <PawMark className="w-10 h-10 mb-2 opacity-60" />
        {fallbackLabel && (
          <span className="text-xs font-medium text-[#55665E] px-3 text-center truncate max-w-full">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
