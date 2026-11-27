import React, { useState } from 'react';
import { Utensils } from 'lucide-react';
import { sanitizeImageUrl } from '../utils/tenantStore';

interface DishImageProps {
  src?: string | null;
  alt: string;
  className?: string;
}

export const DishImage: React.FC<DishImageProps> = ({ src, alt, className = '' }) => {
  const safeSrc = sanitizeImageUrl(src);
  const [failed, setFailed] = useState(false);

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EFECE3] text-[#5E6862] select-none ${className}`}
        role="img"
        aria-label={alt}
      >
        <Utensils className="w-7 h-7 text-[#11382B]/40 mb-1.5" aria-hidden="true" />
        <span className="text-xs font-medium text-[#5E6862] px-3 text-center line-clamp-1">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#EFECE3] ${className}`}
    />
  );
};
