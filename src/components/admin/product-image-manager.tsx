'use client';

import { ImagePlus, Loader2, Star, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError } from '@/components/ui/input';
import { apiFetch, apiFetchForm, resolveApiError } from '@/lib/api-client';
import {
  PRODUCT_IMAGE_ALLOWED_TYPES,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
} from '@/lib/product-images';
import { cn } from '@/lib/utils';
import type { Product, ProductImage } from '@/types';

function sortImages(images: ProductImage[]): ProductImage[] {
  return [...images].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
}

export function AdminProductImageManager({
  product,
  onImagesChange,
}: {
  product: Product;
  onImagesChange?: (productId: string, images: ProductImage[]) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [images, setImages] = useState<ProductImage[]>(() =>
    sortImages(product.product_images ?? []),
  );
  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);

  useEffect(() => {
    setImages(sortImages(product.product_images ?? []));
  }, [product.product_images]);

  function commit(next: ProductImage[]) {
    const sorted = sortImages(next);
    setImages(sorted);
    onImagesChange?.(product.id, sorted);
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || isUploading) return;

    setError(null);
    const files = Array.from(fileList);
    const remaining = PRODUCT_IMAGE_MAX_COUNT - images.length;

    if (remaining <= 0) {
      setError(t('admin.imageLimit', { count: PRODUCT_IMAGE_MAX_COUNT }));
      return;
    }
    if (files.length > remaining) {
      setError(t('admin.imageLimit', { count: PRODUCT_IMAGE_MAX_COUNT }));
    }

    setIsUploading(true);
    let uploaded = 0;

    try {
      for (const file of files.slice(0, remaining)) {
        if (!(PRODUCT_IMAGE_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
          setError(t('admin.imageTypeInvalid'));
          continue;
        }
        if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
          setError(t('admin.imageTooLarge'));
          continue;
        }

        const form = new FormData();
        form.append('productId', product.id);
        form.append('file', file);

        const result = await apiFetchForm<{ images: ProductImage[] }>(
          '/api/admin/products/images',
          form,
        );
        commit(result.images);
        uploaded += 1;
      }

      if (uploaded > 0) toast.success(t('admin.imageAdded'));
      router.refresh();
    } catch (uploadError) {
      setError(resolveApiError(uploadError, t));
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleSetPrimary(image: ProductImage) {
    if (busyImageId || image.is_primary) return;

    setBusyImageId(image.id);
    setError(null);
    try {
      const result = await apiFetch<{ images: ProductImage[] }>(
        '/api/admin/products/images',
        {
          method: 'PATCH',
          body: JSON.stringify({
            productId: product.id,
            imageId: image.id,
            isPrimary: true,
          }),
        },
      );
      commit(result.images);
      toast.success(t('admin.primaryUpdated'));
      router.refresh();
    } catch (mutationError) {
      setError(resolveApiError(mutationError, t));
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleRemove(image: ProductImage) {
    if (busyImageId) return;
    if (!window.confirm(t('admin.confirmRemoveImage'))) return;

    setBusyImageId(image.id);
    setError(null);
    try {
      const result = await apiFetch<{ images: ProductImage[] }>(
        '/api/admin/products/images',
        {
          method: 'DELETE',
          body: JSON.stringify({ productId: product.id, imageId: image.id }),
        },
      );
      commit(result.images);
      toast.success(t('admin.imageRemoved'));
      router.refresh();
    } catch (mutationError) {
      setError(resolveApiError(mutationError, t));
    } finally {
      setBusyImageId(null);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={t('admin.manageImages')}
          title={t('admin.manageImages')}
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DialogTrigger>

      <DialogContent className="max-w-2xl">
        <div className="space-y-1 pr-8">
          <DialogTitle>{t('admin.imagesTitle')}</DialogTitle>
          <DialogDescription>{t('admin.imagesDesc')}</DialogDescription>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {t('admin.imageCount', {
              count: images.length,
              max: PRODUCT_IMAGE_MAX_COUNT,
            })}
          </Badge>
          <input
            ref={inputRef}
            type="file"
            accept={PRODUCT_IMAGE_ALLOWED_TYPES.join(',')}
            multiple
            className="sr-only"
            onChange={(event) => void handleFiles(event.target.files)}
            disabled={isUploading || images.length >= PRODUCT_IMAGE_MAX_COUNT}
          />
          <Button
            type="button"
            size="sm"
            onClick={() => inputRef.current?.click()}
            disabled={isUploading || images.length >= PRODUCT_IMAGE_MAX_COUNT}
            isLoading={isUploading}
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            {isUploading ? t('admin.uploadingImages') : t('admin.addImages')}
          </Button>
        </div>

        <p className="mt-2 text-xs text-muted-foreground">
          {t('admin.imageHint', {
            size: `${PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
            count: PRODUCT_IMAGE_MAX_COUNT,
          })}
        </p>
        <FieldError message={error} />

        {images.length === 0 ? (
          <EmptyState
            className="mt-4 py-10"
            icon={<ImagePlus className="h-8 w-8" aria-hidden="true" />}
            title={t('admin.imageEmpty')}
            description={t('admin.imageEmptyDesc')}
          />
        ) : (
          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((image) => {
              const isBusy = busyImageId === image.id;

              return (
                <li
                  key={image.id}
                  className="space-y-2 rounded-lg border border-border bg-card p-2"
                >
                  <div className="relative aspect-square overflow-hidden rounded-md bg-muted">
                    <Image
                      src={image.url}
                      alt={image.alt ?? ''}
                      fill
                      sizes="(max-width: 640px) 40vw, 180px"
                      className="object-cover"
                    />
                    {image.is_primary ? (
                      <span className="absolute left-2 top-2">
                        <Badge>{t('admin.imagePrimary')}</Badge>
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={image.is_primary ? 'secondary' : 'outline'}
                      className="px-2"
                      onClick={() => void handleSetPrimary(image)}
                      disabled={image.is_primary || isBusy || isUploading}
                      isLoading={isBusy}
                      aria-label={t('admin.setPrimary')}
                      title={t('admin.setPrimary')}
                    >
                      <Star
                        className={cn('h-4 w-4', image.is_primary && 'fill-current')}
                        aria-hidden="true"
                      />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="px-2 text-destructive hover:text-destructive"
                      onClick={() => void handleRemove(image)}
                      disabled={isBusy || isUploading}
                      aria-label={t('admin.removeImage')}
                      title={t('admin.removeImage')}
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
