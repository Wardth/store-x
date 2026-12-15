'use client';

import { useEffect } from 'react';

/**
 * Last-resort boundary for failures in the root layout. It renders its own
 * <html>/<body> with inline styles because globals.css may not have loaded.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[app] root error:', error);
  }, [error]);

  return (
    <html lang="id">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          background: '#fafaf9',
          color: '#1c1f26',
        }}
      >
        <div style={{ maxWidth: '420px', textAlign: 'center' }}>
          <h1 style={{ fontSize: '20px', margin: '0 0 8px' }}>Terjadi kesalahan</h1>
          <p style={{ fontSize: '14px', color: '#6b7280', margin: '0 0 20px' }}>
            Maaf, halaman gagal dimuat. Silakan coba lagi atau muat ulang halaman.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              border: 'none',
              borderRadius: '8px',
              padding: '10px 18px',
              fontSize: '14px',
              fontWeight: 600,
              color: '#ffffff',
              background: '#e2600a',
              cursor: 'pointer',
            }}
          >
            Coba lagi
          </button>
        </div>
      </body>
    </html>
  );
}
