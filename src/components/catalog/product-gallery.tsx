'use client';

import { ChevronLeft, ChevronRight, Package, ZoomIn } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface GalleryImage {
  id: string;
  url: string;
  alt: string;
}

export function ProductGallery({
  images,
  name,
  outOfStock = false,
}: {
  images: GalleryImage[];
  name: string;
  /** Shows the "out of stock" label on top of the photo (checkout is blocked elsewhere). */
  outOfStock?: boolean;
}) {
  const { t } = useTranslation();
  const [activeId, setActiveId] = useState(images[0]?.id ?? '');
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [zoomOpen, setZoomOpen] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const activeIndex = Math.max(
    0,
    images.findIndex((image) => image.id === activeId),
  );
  const active = images[activeIndex] ?? images[0];
  const activeKey = active?.id ?? '';
  const activeFailed = activeKey ? Boolean(failedIds[activeKey]) : false;
  const count = images.length;

  // Switching variants changes the image list. Keep the current photo when it
  // still exists, otherwise show the first photo of the new list at once.
  useEffect(() => {
    if (images.length === 0) {
      if (activeId !== '') setActiveId('');
      return;
    }
    if (!images.some((image) => image.id === activeId)) {
      setActiveId(images[0].id);
    }
  }, [activeId, images]);

  function goTo(index: number) {
    if (count === 0) return;
    setActiveId(images[(index + count) % count].id);
  }

  function step(delta: number) {
    if (count > 1) goTo(activeIndex + delta);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (count < 2) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      goTo(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      goTo(count - 1);
    }
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const touch = event.changedTouches[0];
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || count < 2) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;

    // Only respond to deliberate horizontal swipes so vertical scrolling wins.
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) return;
    step(deltaX < 0 ? 1 : -1);
  }

  if (!active) {
    return (
      <div className="grid aspect-square w-full place-items-center rounded-lg border border-border bg-muted text-muted-foreground">
        <Package className="h-14 w-14" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-roledescription="carousel"
        aria-label={t('products.galleryLabel')}
        tabIndex={count > 1 ? 0 : undefined}
        onKeyDown={handleKeyDown}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="group relative aspect-square w-full touch-pan-y overflow-hidden rounded-lg border border-border bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        {activeFailed ? (
          <span className="grid h-full w-full place-items-center text-muted-foreground">
            <Package className="h-14 w-14" aria-hidden="true" />
          </span>
        ) : (
          <>
            {/* Every photo of the selected variant stays mounted (max 3) so
                switching photos is an instant crossfade instead of a reload. */}
            <button
              type="button"
              onClick={() => {
                setIsZoomed(false);
                setZoomOpen(true);
              }}
              aria-label={t('products.zoomImage')}
              className="absolute inset-0 block h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              {images.map((image, index) => {
                if (failedIds[image.id]) return null;
                const isActive = image.id === active.id;
                return (
                  <Image
                    key={image.id}
                    src={image.url}
                    alt={image.alt || name}
                    aria-hidden={!isActive}
                    fill
                    priority={index === 0}
                    loading={index === 0 ? undefined : 'eager'}
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    draggable={false}
                    onError={() =>
                      setFailedIds((prev) =>
                        prev[image.id] ? prev : { ...prev, [image.id]: true },
                      )
                    }
                    className={cn(
                      'object-cover transition-opacity duration-200 ease-out',
                      isActive ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                );
              })}
            </button>
            {outOfStock ? (
              <span className="pointer-events-none absolute inset-0 grid place-items-center bg-background/55">
                <span className="rounded-full bg-destructive px-4 py-1.5 text-sm font-semibold text-destructive-foreground shadow-soft">
                  {t('products.outOfStock')}
                </span>
              </span>
            ) : null}
            <span className="pointer-events-none absolute left-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-background/85 text-foreground shadow-soft backdrop-blur">
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </span>
          </>
        )}

        {count > 1 ? (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label={t('products.previousImage')}
              className="absolute left-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-border bg-background/85 text-foreground shadow-soft backdrop-blur transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:left-3 sm:h-10 sm:w-10"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label={t('products.nextImage')}
              className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-border bg-background/85 text-foreground shadow-soft backdrop-blur transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:right-3 sm:h-10 sm:w-10"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>

            <span
              aria-live="polite"
              className="absolute right-3 top-3 rounded-full bg-foreground/70 px-2.5 py-1 text-xs font-medium text-background"
            >
              {t('products.imageCounter', { current: activeIndex + 1, total: count })}
            </span>
            <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5">
              {images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => goTo(index)}
                  aria-label={t('products.thumbnailLabel', { index: index + 1 })}
                  aria-current={index === activeIndex ? 'true' : undefined}
                  className={cn(
                    'h-1.5 rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    index === activeIndex
                      ? 'w-5 bg-primary'
                      : 'w-1.5 bg-background/80 hover:bg-background',
                  )}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <p className="text-center text-xs text-muted-foreground sm:hidden">
          {t('products.swipeHint')}
        </p>
      ) : null}

      {count > 1 ? (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {images.map((image, index) => (
            <li key={image.id} className="shrink-0">
              <button
                type="button"
                onClick={() => goTo(index)}
                aria-label={t('products.thumbnailLabel', { index: index + 1 })}
                aria-pressed={image.id === active.id}
                className={cn(
                  'relative h-16 w-16 overflow-hidden rounded-md border bg-muted transition-colors',
                  image.id === active.id
                    ? 'border-primary ring-2 ring-primary/40'
                    : 'border-border',
                )}
              >
                <Image
                  src={image.url}
                  alt=""
                  fill
                  sizes="64px"
                  loading="eager"
                  className="object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <Dialog
        open={zoomOpen}
        onOpenChange={(open) => {
          setZoomOpen(open);
          if (!open) setIsZoomed(false);
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogTitle className="sr-only">{active.alt || name}</DialogTitle>
          <DialogDescription className="sr-only">{t('products.zoomHint')}</DialogDescription>
          <div className="mt-2 max-h-[78dvh] w-full overflow-auto rounded-md bg-muted">
            {activeFailed ? (
              <span className="grid aspect-square w-full place-items-center text-muted-foreground">
                <Package className="h-14 w-14" aria-hidden="true" />
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setIsZoomed((current) => !current)}
                aria-pressed={isZoomed}
                aria-label={t('products.zoomToggle')}
                className={cn(
                  'relative block aspect-square transition-[width] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isZoomed ? 'w-[200%] cursor-zoom-out' : 'w-full cursor-zoom-in',
                )}
              >
                <Image
                  src={active.url}
                  alt={active.alt || name}
                  fill
                  sizes="(max-width: 1024px) 100vw, 768px"
                  draggable={false}
                  className="object-contain"
                />
              </button>
            )}
          </div>
          <p className="pt-2 text-center text-xs text-muted-foreground">
            {t('products.zoomHint')}
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
