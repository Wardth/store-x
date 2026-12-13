export const CART_UPDATED_EVENT = 'bj:cart-updated';

/** Notifies the navbar badge that the cart changed (client-side only). */
export function emitCartUpdated(count?: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<{ count?: number }>(CART_UPDATED_EVENT, { detail: { count } }));
}

export function subscribeCartUpdated(handler: (count?: number) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ count?: number }>).detail;
    handler(detail?.count);
  };

  window.addEventListener(CART_UPDATED_EVENT, listener);
  return () => window.removeEventListener(CART_UPDATED_EVENT, listener);
}
