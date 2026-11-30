import { useState, type ReactNode } from 'react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  fallbackIcon?: ReactNode;
}

export function ResilientImage({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-50 via-slate-50 to-emerald-50 dark:from-slate-800 dark:via-slate-900 dark:to-indigo-950 text-indigo-600 dark:text-indigo-300',
  fallbackIcon,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div role="img" aria-label={alt} className={fallbackClassName}>
        {fallbackIcon}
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
