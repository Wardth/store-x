import { ProductGridSkeleton } from '@/components/catalog/product-card-skeleton';
import { Skeleton } from '@/components/ui/feedback';

export default function ProductDetailLoading() {
  return (
    <div className="container space-y-12 py-8">
      <div className="flex items-center gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-4" />
        <Skeleton className="h-4 w-24" />
      </div>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="space-y-3">
          <Skeleton className="aspect-square w-full rounded-lg" />
          <div className="flex gap-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-16" />
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="space-y-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-3/4 max-w-full" />
            <Skeleton className="h-4 w-1/2" />
          </div>
          <div className="space-y-3 rounded-lg border border-border bg-card p-5">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-48 max-w-full" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-11 w-28" />
            <Skeleton className="h-11 flex-1" />
          </div>
          <Skeleton className="h-16 w-full rounded-lg" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-36 w-full rounded-lg" />
        <Skeleton className="h-36 w-full rounded-lg" />
      </div>

      <div className="space-y-6">
        <div className="space-y-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
        <ProductGridSkeleton count={4} />
      </div>
    </div>
  );
}
