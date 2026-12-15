import { ProductGridSkeleton } from '@/components/catalog/product-card-skeleton';
import { Skeleton } from '@/components/ui/feedback';

export default function Loading() {
  return (
    <div className="container space-y-8 py-10">
      <div className="space-y-2 border-b border-border pb-6">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <ProductGridSkeleton count={8} />
    </div>
  );
}
