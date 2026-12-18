'use client';

import { Check, ChevronDown, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { FieldError, Input } from '@/components/ui/input';
import type { AppLanguage } from '@/i18n/config';
import { apiFetch, resolveApiError } from '@/lib/api-client';
import { localized } from '@/lib/localized';
import { cn } from '@/lib/utils';
import type { Category } from '@/types';

/**
 * Searchable category dropdown that can also create a category inline.
 *
 * Typing a name that is not in the list shows `+ Tambah kategori "<name>"`;
 * clicking it calls `POST /api/admin/categories`, appends the returned category
 * to the parent's list and selects it immediately (no page refresh). Names that
 * already exist in any letter case are selected instead of duplicated.
 */
export function CategoryPicker({
  id,
  categories,
  value,
  onChange,
  onCategoryCreated,
  language,
  disabled = false,
}: {
  id: string;
  categories: Category[];
  value: string;
  onChange: (categoryId: string) => void;
  onCategoryCreated?: (category: Category) => void;
  language: AppLanguage;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = categories.find((category) => category.id === value) ?? null;
  const selectedLabel = selected ? localized(language, selected.name_id, selected.name_en) : '';
  const term = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (term === '') return categories;
    return categories.filter((category) => {
      const label = localized(language, category.name_id, category.name_en).toLowerCase();
      return (
        category.name_id.toLowerCase().includes(term) ||
        category.name_en.toLowerCase().includes(term) ||
        label.includes(term)
      );
    });
  }, [categories, language, term]);

  const exactMatch = useMemo(() => {
    if (term === '') return null;
    return (
      categories.find(
        (category) =>
          category.name_id.trim().toLowerCase() === term ||
          category.name_en.trim().toLowerCase() === term,
      ) ?? null
    );
  }, [categories, term]);

  const canCreate = term !== '' && !exactMatch;

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [open]);


  function selectCategory(categoryId: string) {
    onChange(categoryId);
    setOpen(false);
    setQuery('');
    setError(null);
  }

  async function createCategory() {
    const name = query.trim();
    if (name === '' || creating) return;

    if (exactMatch) {
      selectCategory(exactMatch.id);
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const category = await apiFetch<Category>('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      onCategoryCreated?.(category);
      selectCategory(category.id);
      toast.success(t('admin.categoryCreated', { name: category.name_id }));
    } catch (createError) {
      const message = resolveApiError(createError, t);
      setError(message);
      toast.error(message);
    } finally {
      setCreating(false);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (event.key !== 'Enter') return;

    event.preventDefault();
    if (exactMatch) {
      selectCategory(exactMatch.id);
    } else if (canCreate) {
      void createCategory();
    } else if (filtered.length === 1) {
      selectCategory(filtered[0].id);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={id}
          value={open ? query : selectedLabel}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={selectedLabel || t('admin.categorySearchPlaceholder')}
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          disabled={disabled}
          className="pl-9 pr-9"
        />
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
      </div>

      {open ? (
        <div
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-30 mt-1 w-full rounded-md border border-border bg-card p-1 shadow-lift"
        >
          <div className="max-h-64 overflow-y-auto">
            {filtered.map((category) => {
              const label = localized(language, category.name_id, category.name_en);
              const isSelected = category.id === value;
              return (
                <button
                  key={category.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => selectCategory(category.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected && 'bg-secondary font-medium',
                  )}
                >
                  <span className="truncate">{label}</span>
                  {isSelected ? (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}

            {filtered.length === 0 && !canCreate ? (
              <p className="px-2 py-2 text-xs text-muted-foreground">
                {t('admin.productCategoryEmpty')}
              </p>
            ) : null}
          </div>

          {canCreate ? (
            <div className="mt-1 border-t border-border pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full justify-start"
                onClick={() => void createCategory()}
                disabled={creating}
                isLoading={creating}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t('admin.categoryAddNew', { name: query.trim() })}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <FieldError message={error} />
    </div>
  );
}
