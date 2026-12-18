'use client';

import { ImagePlus, Loader2, Star, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/feedback';
import { FieldError } from '@/components/ui/input';
import { apiFetch, apiFetchForm, resolveApiError } from '@/lib/api-client';
import {
  PRODUCT_IMAGE_ALLOWED_TYPES,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
} from '@/lib/product-images';
import { cn } from '@/lib/utils';
import type { VariantImage } from '@/types';

function sortImages(images: VariantImage[]): VariantImage[] {
  return [...images].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
}

/**
 * Inline photo manager for one colour option. Uploads go to the shared
 * `products` bucket under `variants/<variantId>/`, mirroring the product
 * gallery behaviour (primary photo, remove, max count).
 */
export function AdminVariantImageGrid({
  variantId,
  images,
  onImagesChange,
}: {
  variantId: string;
  images: VariantImage[];
  onImagesChange: (images: VariantImage[]) => void;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);

  const [error, setError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [busyImageId, setBusyImageId] = useState<string | null>(null);

  const sorted = sortImages(images);
  const atLimit = sorted.length >= PRODUCT_IMAGE_MAX_COUNT;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0 || isUploading) return;

    setError(null);
    const files = Array.from(fileList);
    const remaining = PRODUCT_IMAGE_MAX_COUNT - sorted.length;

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
        form.append('variantId', variantId);
        form.append('file', file);

        const result = await apiFetchForm<{ images: VariantImage[] }>(
          '/api/admin/products/variants/images',
          form,
        );
        onImagesChange(result.images);
        uploaded += 1;
      }

      if (uploaded > 0) toast.success(t('admin.imageAdded'));
    } catch (uploadError) {
      setError(resolveApiError(uploadError, t));
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  async function handleSetPrimary(image: VariantImage) {
    if (busyImageId || image.is_primary) return;

    setBusyImageId(image.id);
    setError(null);
    try {
      const result = await apiFetch<{ images: VariantImage[] }>(
        '/api/admin/products/variants/images',
        {
          method: 'PATCH',
          body: JSON.stringify({ variantId, imageId: image.id, isPrimary: true }),
        },
      );
      onImagesChange(result.images);
      toast.success(t('admin.primaryUpdated'));
    } catch (mutationError) {
      setError(resolveApiError(mutationError, t));
    } finally {
      setBusyImageId(null);
    }
  }

  async function handleRemove(image: VariantImage) {
    if (busyImageId) return;
    if (!window.confirm(t('admin.confirmRemoveImage'))) return;

    setBusyImageId(image.id);
    setError(null);
    try {
      const result = await apiFetch<{ images: VariantImage[] }>(
        '/api/admin/products/variants/images',
        {
          method: 'DELETE',
          body: JSON.stringify({ variantId, imageId: image.id }),
        },
      );
      onImagesChange(result.images);
      toast.success(t('admin.imageRemoved'));
    } catch (mutationError) {
      setError(resolveApiError(mutationError, t));
    } finally {
      setBusyImageId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-secondary/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">{t('admin.variantImages')}</p>
        <Badge variant="outline">
          {t('admin.imageCount', { count: sorted.length, max: PRODUCT_IMAGE_MAX_COUNT })}
        </Badge>
        <input
          ref={inputRef}
          type="file"
          accept={PRODUCT_IMAGE_ALLOWED_TYPES.join(',')}
          multiple
          className="sr-only"
          onChange={(event) => void handleFiles(event.target.files)}
          disabled={isUploading || atLimit}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={isUploading || atLimit}
          isLoading={isUploading}
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          {isUploading ? t('admin.uploadingImages') : t('admin.addImages')}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {t('admin.imageHint', {
          size: `${PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
          count: PRODUCT_IMAGE_MAX_COUNT,
        })}
      </p>
      <FieldError message={error} />

      {sorted.length === 0 ? (
        <EmptyState
          className="py-6"
          icon={<ImagePlus className="h-6 w-6" aria-hidden="true" />}
          title={t('admin.imageEmpty')}
          description={t('admin.variantImageEmptyDesc')}
        />
      ) : (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {sorted.map((image) => {
            const isBusy = busyImageId === image.id;

            return (
              <li
                key={image.id}
                className="space-y-1.5 rounded-md border border-border bg-card p-1.5"
              >
                <div className="relative aspect-square overflow-hidden rounded bg-muted">
                  <Image
                    src={image.url}
                    alt={image.alt ?? ''}
                    fill
                    sizes="(max-width: 640px) 30vw, 120px"
                    className="object-cover"
                  />
                  {image.is_primary ? (
                    <span className="absolute left-1 top-1">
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
    </div>
  );
}
