import React, { useState, useEffect } from 'react';
import { getOptimizedImageUrl } from '../../utils/imageHelper';

interface StaffAvatarProps {
  src?: string | null;
  alt: string;
  className?: string;
  blankClassName?: string;
}

/**
 * Renders an uploaded staff profile photo, or leaves the avatar frame blank
 * when no profile photo has been uploaded.
 */
export const StaffAvatar: React.FC<StaffAvatarProps> = ({
  src,
  alt,
  className = 'w-8 h-8 rounded-full object-cover border-2 border-[#D9B66F]',
  blankClassName = 'bg-[#FFF9F0] border-[#E8D7B7]',
}) => {
  const [hasError, setHasError] = useState(false);
  const trimmed = (src || '').trim();

  useEffect(() => {
    setHasError(false);
  }, [trimmed]);

  if (!trimmed || hasError) {
    return (
      <div
        aria-label={alt}
        className={`${className} ${blankClassName} shrink-0`}
      />
    );
  }

  return (
    <img
      src={getOptimizedImageUrl(trimmed)}
      alt={alt}
      onError={() => setHasError(true)}
      className={className}
    />
  );
};
