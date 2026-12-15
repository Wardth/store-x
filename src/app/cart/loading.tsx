import { Skeleton } from '@/components/ui/feedback';

export default function CartLoading() {
  return (
    <div className="container space-y-8 py-10">
      <div className="space-y-2 border-b border-border pb-6">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <section className="surface-card space-y-4 px-4 py-4 sm:px-6">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="flex gap-4 border-b border-border pb-4 last:border-b-0 last:pb-0"
            >
              <Skeleton className="h-20 w-20 shrink-0" />
              <div className="flex-1 space-y-3">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-24" />
                <div className="flex items-center justify-between gap-3">
                  <Skeleton className="h-8 w-28" />
                  <Skeleton className="h-4 w-20" />
                </div>
              </div>
            </div>
          ))}
        </section>

        <aside className="space-y-4">
          <div className="surface-card space-y-3 p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </aside>
      </div>
    </div>
  );
}
