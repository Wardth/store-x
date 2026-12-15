import { ProductGridSkeleton } from '@/components/catalog/product-card-skeleton';
import { Skeleton } from '@/components/ui/feedback';

export default function ProductsLoading() {
  return (
    <div className="container space-y-8 py-10">
      <div className="space-y-2 border-b border-border pb-6">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-56 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      <div className="grid gap-8 lg:grid-cols-[280px_1fr]">
        <aside className="surface-card space-y-4 p-4 sm:p-5">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <div className="grid grid-cols-2 gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </aside>

        <section className="space-y-6">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-24" />
          </div>
          <ProductGridSkeleton count={9} />
        </section>
      </div>
    </div>
  );
}
