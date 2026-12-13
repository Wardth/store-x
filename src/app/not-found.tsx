import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { getServerT } from '@/i18n/server';
import { getRequestLanguage } from '@/lib/language';

export default function NotFound() {
  const t = getServerT(getRequestLanguage());

  return (
    <div className="page-shell">
      <EmptyState
        title={t('common.noResults')}
        description={t('errors.notFound')}
        action={
          <Button asChild>
            <Link href="/">{t('common.backHome')}</Link>
          </Button>
        }
      />
    </div>
  );
}
