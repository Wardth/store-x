import { Package } from 'lucide-react';
import Image from 'next/image';

import { cn } from '@/lib/utils';

/** Small square product thumbnail with an icon fallback (server-safe). */
export function ProductThumb({
  src,
  alt,
  className,
  size = 64,
}: {
  src: string | null;
  alt: string;
  className?: string;
  size?: number;
}) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-md bg-secondary',
        className,
      )}
    >
      {src ? (
        <Image
          src={src}
          alt={alt}
          width={size}
          height={size}
          className="h-full w-full object-cover"
        />
      ) : (
        <Package className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      )}
    </span>
  );
}
