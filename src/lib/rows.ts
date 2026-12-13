export function asRows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

export function asRow<T>(data: unknown): T | null {
  return data && typeof data === 'object' ? (data as T) : null;
}

export function asCount(count: number | null | undefined): number {
  return typeof count === 'number' && Number.isFinite(count) ? count : 0;
}
