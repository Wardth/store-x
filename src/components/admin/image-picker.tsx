'use client';

import { ImagePlus, X } from 'lucide-react';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/feedback';
import { FieldError } from '@/components/ui/input';
import {
  PRODUCT_IMAGE_ALLOWED_TYPES,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MAX_COUNT,
} from '@/lib/product-images';

export interface PendingImage {
  id: string;
  file: File;
  previewUrl: string;
}

function newId(): string {
  return `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Local photo picker with instant previews. Files stay in memory until the
 * parent form creates the product/variant, then they are uploaded to the
 * existing `/api/admin/products(/variants)/images` endpoints.
 */
export function AdminImagePicker({
  label,
  images,
  onChange,
  hint,
}: {
  label: string;
  images: PendingImage[];
  onChange: (next: PendingImage[]) => void;
  hint?: string;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const atLimit = images.length >= PRODUCT_IMAGE_MAX_COUNT;

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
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

    const accepted: PendingImage[] = [];
    for (const file of files.slice(0, remaining)) {
      if (!(PRODUCT_IMAGE_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
        setError(t('admin.imageTypeInvalid'));
        continue;
      }
      if (file.size > PRODUCT_IMAGE_MAX_BYTES) {
        setError(t('admin.imageTooLarge'));
        continue;
      }
      accepted.push({ id: newId(), file, previewUrl: URL.createObjectURL(file) });
    }

    if (accepted.length > 0) onChange([...images, ...accepted]);
    if (inputRef.current) inputRef.current.value = '';
  }

  function handleRemove(image: PendingImage) {
    URL.revokeObjectURL(image.previewUrl);
    onChange(images.filter((item) => item.id !== image.id));
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium">{label}</p>
        <Badge variant="outline">
          {t('admin.imageCount', { count: images.length, max: PRODUCT_IMAGE_MAX_COUNT })}
        </Badge>
        <input
          ref={inputRef}
          type="file"
          accept={PRODUCT_IMAGE_ALLOWED_TYPES.join(',')}
          multiple
          className="sr-only"
          onChange={(event) => handleFiles(event.target.files)}
          disabled={atLimit}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={atLimit}
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          {t('admin.addImages')}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">
        {hint ?? t('admin.imagePreviewHint')}{' '}
        {t('admin.imageHint', {
          size: `${PRODUCT_IMAGE_MAX_BYTES / (1024 * 1024)} MB`,
          count: PRODUCT_IMAGE_MAX_COUNT,
        })}
      </p>
      <FieldError message={error} />

      {images.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {images.map((image, index) => (
            <li
              key={image.id}
              className="relative overflow-hidden rounded-md border border-border bg-muted"
            >
              <div className="relative aspect-square">
                <Image
                  src={image.previewUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 30vw, 120px"
                  className="object-cover"
                />
                {index === 0 ? (
                  <span className="absolute left-1 top-1">
                    <Badge>{t('admin.imagePrimary')}</Badge>
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => handleRemove(image)}
                aria-label={t('admin.removeSelectedImage')}
                title={t('admin.removeSelectedImage')}
                className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-background/90 text-destructive shadow-soft transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
