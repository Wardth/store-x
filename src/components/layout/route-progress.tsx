'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

function findInternalLink(event: MouseEvent): HTMLAnchorElement | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;

  const target = event.target as Element | null;
  const anchor = target?.closest?.('a[href]');
  if (!(anchor instanceof HTMLAnchorElement)) return null;
  if (anchor.target && anchor.target !== '_self') return null;
  if (anchor.hasAttribute('download')) return null;
  if (anchor.getAttribute('aria-disabled') === 'true') return null;

  const href = anchor.getAttribute('href');
  if (!href || href.startsWith('#')) return null;
  if (/^(mailto:|tel:|javascript:)/i.test(href)) return null;

  let nextUrl: URL;
  try {
    nextUrl = new URL(anchor.href, window.location.href);
  } catch {
    return null;
  }
  if (nextUrl.origin !== window.location.origin) return null;

  const currentUrl = new URL(window.location.href);
  if (nextUrl.pathname === currentUrl.pathname && nextUrl.search === currentUrl.search) {
    return null;
  }

  return anchor;
}

/**
 * Thin top bar that gives immediate feedback when a buyer navigates between screens.
 * Completion is driven by the App Router pathname/search change, with a timeout
 * safety net so the indicator can never get stuck if a navigation is cancelled.
 */
export function RouteProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [visible, setVisible] = useState(false);
  const [width, setWidth] = useState(0);

  const activeRef = useRef(false);
  const intervalRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const hideTimeoutRef = useRef<number | null>(null);

  const stopTimers = useCallback(() => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    if (!activeRef.current) return;
    stopTimers();
    setWidth(100);
    if (hideTimeoutRef.current !== null) window.clearTimeout(hideTimeoutRef.current);
    hideTimeoutRef.current = window.setTimeout(() => {
      hideTimeoutRef.current = null;
      activeRef.current = false;
      setVisible(false);
      setWidth(0);
    }, 260);
  }, [stopTimers]);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!findInternalLink(event)) return;

      stopTimers();
      if (hideTimeoutRef.current !== null) {
        window.clearTimeout(hideTimeoutRef.current);
        hideTimeoutRef.current = null;
      }

      activeRef.current = true;
      setVisible(true);
      setWidth(12);

      intervalRef.current = window.setInterval(() => {
        setWidth((current) =>
          current >= 90 ? current : Math.min(90, current + Math.max(2, (90 - current) * 0.18)),
        );
      }, 220);

      // Safety net: never leave the bar stuck if a navigation is cancelled.
      timeoutRef.current = window.setTimeout(finish, 6000);
    }

    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [finish, stopTimers]);

  useEffect(() => {
    if (activeRef.current) finish();
  }, [routeKey, finish]);

  useEffect(
    () => () => {
      stopTimers();
      if (hideTimeoutRef.current !== null) window.clearTimeout(hideTimeoutRef.current);
    },
    [stopTimers],
  );

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px] transition-opacity duration-200',
        visible ? 'opacity-100' : 'opacity-0',
      )}
    >
      <div
        className="h-full rounded-r-full bg-primary shadow-[0_0_12px_hsl(var(--primary)/0.55)] transition-[width] duration-200 ease-out"
        style={{ width: `${width}%` }}
      />
    </div>
  );
}
