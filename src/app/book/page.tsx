import Link from "next/link";
import Logo from "@/components/Logo";
import BookingStudio from "@/components/BookingStudio";
import { getPublicHours, getPublicServices, getPublicSettings, getUpcomingBlockedDates } from "@/lib/public-data";
import { onlineTill, paymentsEnabled } from "@/lib/payments";

export const dynamic = "force-dynamic";

const HERO = "https://images.unsplash.com/photo-1572955304332-bf714bd49add?auto=format&fit=crop&crop=faces&w=1100&h=900&q=70";

export default async function BookPage({
  searchParams,
}: {
  searchParams: { service?: string };
}) {
  // Cached reads: photos come as small links, not embedded in the page.
  const [services, settings, hours, blockedDates] = await Promise.all([
    getPublicServices(),
    getPublicSettings(),
    getPublicHours(),
    getUpcomingBlockedDates(),
  ]);

  const openDays = hours.filter((h) => h.isOpen).map((h) => h.dayOfWeek);
  // The till the online prompt pays into wins; otherwise the one set in admin.
  const till = onlineTill() || settings.tillNumber || "";

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-violet-100/80 bg-white/80 backdrop-blur-md">
        <div className="container-px flex h-16 items-center justify-between">
          <Logo />
          <Link href="/" className="text-sm text-charcoal-muted transition hover:text-violet-700">
            Back to site
          </Link>
        </div>
      </header>

      {/* Soft purple band with the photo; the appointment card overlaps it */}
      <section className="relative isolate overflow-hidden bg-gradient-to-br from-violet-200/80 via-violet-100 to-fuchsia-100/70">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="animate-drift absolute -left-24 top-10 h-72 w-72 rounded-full bg-white/40 blur-3xl" />
          <div className="animate-drift absolute bottom-0 left-1/3 h-56 w-56 rounded-full bg-fuchsia-200/50 blur-3xl" style={{ ["--dur" as string]: "13s" }} />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={HERO}
          alt=""
          aria-hidden="true"
          className="absolute inset-y-0 right-0 -z-10 hidden h-full w-[46%] object-cover object-[center_25%] lg:block"
        />
        <div aria-hidden className="absolute inset-y-0 right-0 -z-10 hidden w-[46%] bg-gradient-to-r from-violet-100 via-violet-100/20 to-transparent lg:block" />

        <div className="container-px relative pb-14 pt-10 sm:pt-14 lg:pb-40 lg:pt-16">
          <div className="max-w-lg">
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-violet-700">
              <span className="h-px w-8 bg-violet-400" /> Appointments
            </p>
            <h1 className="mt-4 font-display text-[2.2rem] font-medium leading-[1.1] text-charcoal sm:text-[3rem]">
              Book your braiding,{" "}
              <span className="bg-gradient-to-r from-violet-700 to-fuchsia-600 bg-clip-text text-transparent">the easy way.</span>
            </h1>
            <p className="mt-4 max-w-md text-[15px] text-charcoal-soft">
              Pick a style and a time, then secure it with an M-PESA deposit. Studio or home visits in Nairobi.
            </p>
            <div className="mt-8 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              {[
                ["Choose", "your style"],
                ["Book", "in a minute"],
                ["Pay", "with M-PESA"],
              ].map(([a, b]) => (
                <div key={a}>
                  <p className="font-semibold text-charcoal">{a}</p>
                  <p className="text-charcoal-muted">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main className="container-px relative pb-20 pt-8 lg:pt-12">
        <BookingStudio
          services={services.map((s) => ({
            id: s.id,
            name: s.name,
            description: s.description,
            category: s.category,
            priceKes: s.priceKes,
            outCallPriceKes: s.outCallPriceKes,
            durationMin: s.durationMin,
            imageUrl: s.imageUrl,
          }))}
          initialServiceId={searchParams.service}
          salonName={settings.salonName}
          salonPhone={settings.phone}
          location={settings.location}
          openDays={openDays}
          blockedDates={blockedDates}
          mpesaNumber={settings.mpesaNumber}
          tillNumber={till}
          stkEnabled={paymentsEnabled()}
          depositPercent={settings.depositPercent}
        />
      </main>
    </div>
  );
}
