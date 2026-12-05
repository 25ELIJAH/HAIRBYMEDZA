import { LoadingLabel, Skeleton } from "@/components/Skeleton";

// Skeleton of the booking page, shown while services and hours load.
export default function Loading() {
  return (
    <div className="min-h-screen bg-white">
      <LoadingLabel text="Loading booking page…" />
      <div className="border-b border-violet-100 bg-white">
        <div className="container-px flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 !rounded-full" />
            <Skeleton className="h-4 w-36" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      </div>
      <div className="bg-gradient-to-br from-violet-200/80 via-violet-100 to-fuchsia-100/70">
        <div className="container-px pb-14 pt-12 lg:pb-40">
          <Skeleton className="h-3 w-32 !bg-white/70" />
          <Skeleton className="mt-5 h-10 w-full max-w-md !bg-white/70" />
          <Skeleton className="mt-3 h-10 w-2/3 max-w-sm !bg-white/70" />
          <Skeleton className="mt-6 h-4 w-full max-w-sm !bg-white/70" />
        </div>
      </div>
      <div className="container-px grid gap-8 pb-16 pt-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-12">
        <div className="space-y-6">
          <Skeleton className="h-8 w-56" />
          <div className="grid gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
            <Skeleton className="h-80 !rounded-3xl" />
            <Skeleton className="h-80 !rounded-3xl" />
          </div>
        </div>
        <Skeleton className="h-[34rem] !rounded-[28px] lg:-mt-[21rem]" />
      </div>
    </div>
  );
}
