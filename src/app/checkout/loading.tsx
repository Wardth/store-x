import { Skeleton } from '@/components/ui/feedback';

export default function CheckoutLoading() {
  return (
    <div className="container space-y-8 py-10">
      <div className="space-y-2 border-b border-border pb-6">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="surface-card space-y-5 p-5 sm:p-6">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-6 w-40" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
          <Skeleton className="h-24 w-full" />
        </div>

        <aside className="surface-card h-fit space-y-3 p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-11 w-full" />
        </aside>
      </div>
    </div>
  );
}
