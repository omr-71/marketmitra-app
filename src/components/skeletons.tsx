export function Shimmer({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`shimmer block rounded-xl ${className}`} />;
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="card-surface space-y-3 p-5" aria-hidden="true">
      <Shimmer className="h-4 w-1/3" />
      {Array.from({ length: lines }).map((_, i) => (
        <Shimmer key={i} className={`h-3 ${i % 2 ? "w-2/3" : "w-full"}`} />
      ))}
    </div>
  );
}

export function StatSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card-surface space-y-2.5 p-4">
          <Shimmer className="h-3 w-1/2" />
          <Shimmer className="h-6 w-3/4" />
        </div>
      ))}
    </div>
  );
}

export function RowSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="card-surface grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5"
        >
          <Shimmer className="size-10 rounded-2xl" />
          <div className="space-y-2">
            <Shimmer className="h-3.5 w-2/5" />
            <Shimmer className="h-2.5 w-3/5" />
          </div>
          <Shimmer className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}

export function RouteShellSkeleton() {
  return (
    <div
      data-route-shell-skeleton="true"
      className="mx-auto w-full max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-6xl xl:max-w-7xl space-y-6 px-3.5 pb-28 pt-[calc(var(--mm-safe-top,env(safe-area-inset-top,0px))+0.5rem)] sm:px-6 lg:px-4 lg:pb-8 lg:pt-5"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading page content</span>
      <div className="flex items-center justify-between gap-4 border-b border-border/60 pb-4">
        <div className="space-y-2">
          <Shimmer className="h-3 w-36 rounded-md" />
          <Shimmer className="h-7 w-52 rounded-lg" />
        </div>
        <Shimmer className="size-9 rounded-xl md:h-8 md:w-28" />
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7 xl:col-span-8">
          <div className="card-surface space-y-4 p-6">
            <div className="flex items-center justify-between">
              <Shimmer className="h-4 w-32" />
              <Shimmer className="size-12 rounded-2xl" />
            </div>
            <Shimmer className="h-10 w-36" />
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <Shimmer className="h-14 rounded-xl" />
              <Shimmer className="h-14 rounded-xl" />
              <Shimmer className="h-14 rounded-xl" />
              <Shimmer className="h-14 rounded-xl" />
            </div>
          </div>
        </div>
        <div className="lg:col-span-5 xl:col-span-4">
          <CardSkeleton lines={4} />
        </div>
      </div>
      <RowSkeleton rows={3} />
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-5xl space-y-8 px-1 pb-10 pt-6 sm:px-5 lg:space-y-10 lg:pt-8"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading profile</span>
      {/* Hero Banner Skeleton */}
      <div className="card-surface rounded-[2rem] p-6 sm:p-7 lg:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4 sm:gap-5">
            <Shimmer className="size-14 shrink-0 rounded-2xl sm:size-20 sm:rounded-[1.75rem]" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Shimmer className="h-3 w-28 rounded-md" />
              <Shimmer className="h-7 w-48 max-w-full rounded-lg sm:h-9 sm:w-64" />
              <Shimmer className="h-3.5 w-40 max-w-full rounded-md" />
            </div>
          </div>
          <Shimmer className="h-11 w-32 rounded-2xl" />
        </div>
      </div>

      {/* Info Cards Skeleton */}
      <div className="space-y-4">
        <div className="space-y-2">
          <Shimmer className="h-3 w-24 rounded-md" />
          <Shimmer className="h-7 w-44 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={i}
              className="card-surface flex items-center justify-between gap-4 rounded-2xl p-5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <Shimmer className="size-12 shrink-0 rounded-2xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Shimmer className="h-3 w-24 rounded-md" />
                  <Shimmer className="h-4 w-3/4 rounded-md" />
                </div>
              </div>
              <Shimmer className="h-9 w-20 shrink-0 rounded-xl" />
            </div>
          ))}
        </div>
      </div>

      {/* Feedback & Settings Skeleton */}
      <CardSkeleton lines={3} />
    </div>
  );
}

export function LinkNetworkSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-busy="true">
      <span className="sr-only">Loading your Mitra Link network</span>
      {/* Live Network Pulse Skeleton */}
      <div className="card-surface p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Shimmer className="h-3 w-24 rounded-md" />
            <Shimmer className="h-4 w-40 rounded-md" />
          </div>
          <Shimmer className="h-6 w-14 rounded-full" />
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-[150px_1fr]">
          <Shimmer className="min-h-36 rounded-3xl" />
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border bg-card p-3 space-y-2">
                <Shimmer className="h-2.5 w-20 rounded-md" />
                <Shimmer className="h-6 w-12 rounded-md" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Opportunities / Shared Resources Skeleton */}
      <div className="space-y-3">
        <Shimmer className="h-4 w-40 rounded-md" />
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="card-surface space-y-3 p-4">
              <div className="flex items-center gap-3">
                <Shimmer className="size-16 shrink-0 rounded-2xl" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Shimmer className="h-4 w-3/4 rounded-md" />
                  <Shimmer className="h-3 w-1/2 rounded-md" />
                  <Shimmer className="h-3 w-2/3 rounded-md" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <Shimmer className="h-5 w-24 rounded-lg" />
                <Shimmer className="h-7 w-20 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* My Requests Skeleton */}
      <div className="space-y-2.5">
        <Shimmer className="h-4 w-32 rounded-md" />
        <RowSkeleton rows={2} />
      </div>
    </div>
  );
}

export function MatchCandidatesSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true">
      <span className="sr-only">Looking for compatible providers</span>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
          <Shimmer className="h-3 w-28 rounded-md" />
          <div className="flex gap-3">
            <Shimmer className="size-24 shrink-0 rounded-2xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <Shimmer className="h-4 w-3/4 rounded-md" />
              <Shimmer className="h-3 w-1/2 rounded-md" />
              <Shimmer className="h-3 w-2/3 rounded-md" />
              <Shimmer className="h-8 w-32 rounded-xl" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DiagnosisHistorySkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading your saved crop checks</span>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card-surface flex min-w-0 items-center gap-3 p-3">
          <Shimmer className="size-14 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Shimmer className="h-4 w-3/4 rounded-md" />
            <Shimmer className="h-3 w-11/12 rounded-md" />
          </div>
          <Shimmer className="size-8 shrink-0 rounded-xl" />
        </div>
      ))}
    </div>
  );
}

export function TreatmentGuidanceSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true">
      <span className="sr-only">Loading treatment recommendations and sources</span>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 space-y-3 shadow-xs"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
              <Shimmer className="h-4 w-3/5 rounded-md" />
              <Shimmer className="h-3 w-4/5 rounded-md" />
            </div>
            <Shimmer className="h-7 w-28 shrink-0 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChartSkeleton({ variant = "bar" }: { variant?: "bar" | "area" }) {
  const heights =
    variant === "bar"
      ? ["h-16", "h-24", "h-20", "h-28", "h-24", "h-32", "h-28", "h-36"]
      : ["h-12", "h-20", "h-24", "h-22", "h-28", "h-32", "h-30", "h-36"];

  return (
    <div
      className="flex h-48 flex-col justify-between rounded-2xl border border-border/50 bg-muted/20 p-4"
      role="status"
      aria-busy="true"
    >
      <span className="sr-only">Loading price chart</span>
      <div className="flex flex-1 items-end justify-between gap-2 pt-3">
        {heights.map((height, i) => (
          <Shimmer
            key={i}
            className={`w-full ${height} ${variant === "bar" ? "rounded-t-lg rounded-b-sm" : "rounded-xl opacity-75"}`}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border/40 pt-2">
        <Shimmer className="h-2.5 w-12 rounded-md" />
        <Shimmer className="h-2.5 w-12 rounded-md" />
        <Shimmer className="h-2.5 w-12 rounded-md" />
        <Shimmer className="h-2.5 w-12 rounded-md" />
      </div>
    </div>
  );
}

export function NotificationListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" role="status" aria-busy="true">
      <span className="sr-only">Loading notifications</span>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card-surface flex items-start gap-3 p-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex items-center gap-2">
              <Shimmer className="h-5 w-16 rounded-full" />
              <Shimmer className="size-2 rounded-full" />
            </div>
            <Shimmer className="h-4 w-3/4 rounded-md" />
            <Shimmer className="h-3 w-full rounded-md" />
            <Shimmer className="h-3 w-2/3 rounded-md" />
            <Shimmer className="h-2.5 w-28 rounded-md" />
          </div>
          <div className="flex shrink-0 gap-2">
            <Shimmer className="size-8 rounded-xl" />
            <Shimmer className="size-8 rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CropPricePreviewSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3" role="status" aria-busy="true">
      <span className="sr-only">Loading latest market rates</span>
      <div className="space-y-2">
        <Shimmer className="h-3 w-28 rounded-md" />
        <Shimmer className="h-5 w-24 rounded-md" />
      </div>
      <div className="flex flex-col items-end space-y-2">
        <Shimmer className="h-3 w-20 rounded-md" />
        <Shimmer className="h-5 w-24 rounded-md" />
      </div>
    </div>
  );
}
