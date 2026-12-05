import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import WhatsAppButton from "@/components/WhatsAppButton";
import Reveal from "@/components/Reveal";
import { getPublicHours, getPublicServices, getPublicSettings } from "@/lib/public-data";
import { headers } from "next/headers";
import { DAY_NAMES, durationLabel, formatKes, minutesToHHMM } from "@/lib/time";
export const dynamic = "force-dynamic";

const CATEGORY_ORDER = ["Kids", "Teen", "Package"];
const CATEGORY_LABEL: Record<string, string> = {
  Kids: "Kids",
  Teen: "Teens",
  Package: "Packages",
};

export default async function HomePage() {
  // Cached reads: photos come as small links, not embedded in the page.
  const [services, settings, hours] = await Promise.all([
    getPublicServices(),
    getPublicSettings(),
    getPublicHours(),
  ]);

  const categories = [
    ...CATEGORY_ORDER.filter((c) => services.some((s) => s.category === c)),
    ...Array.from(new Set(services.map((s) => s.category)))
      .filter((c) => !CATEGORY_ORDER.includes(c))
      .sort(),
  ];
  const labelFor = (cat: string) => CATEGORY_LABEL[cat] || cat;
  const fromPrice = services.length ? Math.min(...services.map((s) => s.priceKes)) : null;

  const HERO = "https://images.unsplash.com/photo-1572955304332-bf714bd49add?auto=format&fit=crop&crop=faces&w=1800&h=1000&q=70";
  // Organic frames: each photo gets its own shape and rhythm.
  const BLOBS = [
    "58% 42% 52% 48% / 46% 56% 44% 54%",
    "42% 58% 46% 54% / 55% 45% 55% 45%",
    "50% 50% 38% 62% / 44% 60% 40% 56%",
    "62% 38% 55% 45% / 50% 40% 60% 50%",
  ];
  const photos = services.map((s) => s.imageUrl).filter(Boolean) as string[];
  const waNumber = settings.phone.replace(/[^0-9]/g, "");

  return (
    <div className="bg-[#f7f5fb]">
      <SiteHeader />

      {/* ── Hero: rounded photo, wavy edge, flowing lines ───── */}
      <section className="px-3 pt-3 sm:px-5">
        <div className="relative isolate overflow-hidden rounded-t-[28px] sm:rounded-t-[36px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={HERO}
            alt="Box braids by Magdalene Medza"
            fetchPriority="high"
            className="animate-slow-zoom absolute inset-0 -z-20 h-full w-full object-cover object-[center_30%]"
          />
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-[#1e1033]/55 via-[#2a1450]/35 to-[#1e1033]/60" />

          {/* Flowing lines and drifting dots */}
          <svg aria-hidden viewBox="0 0 1200 620" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
            <path
              d="M-20 120 C 160 40, 260 260, 420 170 S 640 40, 760 150"
              fill="none"
              stroke="white"
              strokeOpacity="0.75"
              strokeWidth="1.6"
              className="animate-draw"
              style={{ ["--len" as string]: 1000, ["--dur" as string]: "3.2s" }}
            />
            <path
              d="M760 620 C 820 470, 1000 520, 1060 380 S 1180 200, 1240 260"
              fill="none"
              stroke="white"
              strokeOpacity="0.6"
              strokeWidth="1.4"
              className="animate-draw"
              style={{ ["--len" as string]: 900, ["--dur" as string]: "3.6s", ["--delay" as string]: "0.6s" }}
            />
          </svg>
          <span aria-hidden className="animate-blob absolute left-[9%] top-[14%] -z-10 h-16 w-20 bg-white/90 sm:h-24 sm:w-28" />
          {[
            ["78%", "28%", "2.5"], ["84%", "40%", "1.6"], ["72%", "52%", "1.8"], ["90%", "58%", "2.2"],
            ["66%", "70%", "1.4"], ["20%", "64%", "1.8"], ["12%", "40%", "1.2"],
          ].map(([l, t, sz], i) => (
            <span
              key={i}
              aria-hidden
              className="animate-drift absolute -z-10 rounded-full bg-white/85"
              style={{ left: l, top: t, width: `${sz}vmin`, height: `${sz}vmin`, maxWidth: 14, maxHeight: 14, minWidth: 5, minHeight: 5, ["--delay" as string]: `${i * -1.3}s`, ["--dur" as string]: `${8 + i}s` }}
            />
          ))}

          <div className="flex min-h-[78vh] flex-col items-center justify-center px-6 pb-28 pt-24 text-center text-white sm:min-h-[640px]">
            <p className="animate-fade-up text-xs font-semibold uppercase tracking-[0.28em] text-white/85">
              Hair braiding · Nairobi
            </p>
            <h1
              className="animate-fade-up mt-4 max-w-3xl font-brand text-[2.6rem] font-medium leading-[1.05] sm:text-[4.2rem]"
              style={{ animationDelay: "120ms" }}
            >
              Braiding for kids <span className="italic text-violet-200">&amp;</span> teens
            </h1>
            <p className="animate-fade-up mt-4 max-w-md text-[15px] text-white/85 sm:text-base" style={{ animationDelay: "240ms" }}>
              Studio or home visits{fromPrice != null ? ` · from ${formatKes(fromPrice)}` : ""}. Book online, pay with M-PESA.
            </p>
            <div className="animate-fade-up mt-8 flex flex-wrap justify-center gap-3" style={{ animationDelay: "360ms" }}>
              <Link href="/book" className="rounded-full bg-white px-7 py-3 text-sm font-semibold text-charcoal shadow-lg transition hover:bg-violet-50">
                Book now
              </Link>
              <Link href="/#services" className="rounded-full border border-white/60 px-7 py-3 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/10">
                See prices
              </Link>
            </div>
          </div>

          {/* Wavy bottom edge that slowly moves */}
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-16 overflow-hidden sm:h-24">
            <svg viewBox="0 0 2400 100" preserveAspectRatio="none" className="animate-wave absolute bottom-0 left-0 h-full w-[200%]">
              <path
                d="M0 60 C 200 10, 400 10, 600 50 S 1000 100, 1200 60 S 1400 10, 1800 50 S 2200 100, 2400 60 L 2400 100 L 0 100 Z"
                fill="#f7f5fb"
              />
            </svg>
          </div>
        </div>
      </section>

      {/* ── Styles in organic frames ─────────────────────────── */}
      <section id="services" className="scroll-mt-20 py-16 sm:py-24">
        <div className="container-px">
          <Reveal className="mx-auto max-w-xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-violet-700">Our styles</p>
            <h2 className="mt-3 font-brand text-[2.1rem] font-medium leading-tight text-charcoal sm:text-[2.7rem]">
              Braids, made with care
            </h2>
            <p className="mt-3 text-[15px] text-charcoal-muted">Wash, blow dry and styling included in every price.</p>
          </Reveal>

          {categories.map((cat) => (
            <div key={cat} className="mt-14">
              <Reveal className="mb-8 flex items-center justify-center gap-4">
                <span className="h-px w-10 bg-violet-300" />
                <h3 className="font-brand text-xl font-medium text-violet-800">{labelFor(cat)}</h3>
                <span className="h-px w-10 bg-violet-300" />
              </Reveal>
              <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-4">
                {services
                  .filter((s) => s.category === cat)
                  .map((s, i) => (
                    <Reveal key={s.id} delay={(i % 4) * 90} className="group flex flex-col text-center">
                      <Link href={`/book?service=${s.id}`} className="mx-auto block w-full max-w-[15rem]">
                        <span
                          className="animate-blob relative block aspect-square overflow-hidden bg-gradient-to-br from-violet-100 to-fuchsia-100 shadow-[0_24px_40px_-24px_rgba(76,29,149,0.55)] transition duration-500 group-hover:-translate-y-1"
                          style={{ borderRadius: BLOBS[i % 4], animationDelay: `${i * -2.2}s` }}
                        >
                          {s.imageUrl && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={s.imageUrl} alt={s.name} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                          )}
                        </span>
                      </Link>
                      <h4 className="mt-5 font-brand text-[17px] font-medium leading-snug text-charcoal sm:text-xl">{s.name}</h4>
                      {s.description && (
                        <p className="mx-auto mt-1.5 line-clamp-2 max-w-[16rem] text-[13px] leading-relaxed text-charcoal-muted">{s.description}</p>
                      )}
                      <div className="mx-auto mt-auto w-full max-w-[16rem] pt-4">
                        <div className="flex items-center justify-center gap-3 border-t border-violet-200/70 pt-3 text-[12.5px] text-charcoal-soft">
                          <span>{durationLabel(s.durationMin)}</span>
                          <span className="h-3.5 w-px bg-violet-200" />
                          <span className="font-semibold tabular-nums text-charcoal">{formatKes(s.priceKes)}</span>
                        </div>
                        <p className="mt-1 text-[11.5px] text-charcoal-muted">Home visit {formatKes(s.outCallPriceKes)}</p>
                      </div>
                    </Reveal>
                  ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Story: collage + why families choose us ──────────── */}
      <section id="about" className="relative overflow-hidden pb-20 sm:pb-28">
        <div className="container-px grid items-center gap-14 lg:grid-cols-2 lg:gap-20">
          <Reveal className="relative mx-auto w-full max-w-lg">
            <svg aria-hidden viewBox="0 0 400 300" className="pointer-events-none absolute -bottom-10 -left-10 -z-0 h-60 w-80">
              <path d="M10 250 C 80 120, 160 300, 230 190 S 330 60, 390 120" fill="none" stroke="#a78bfa" strokeWidth="1.5" className="animate-draw" style={{ ["--len" as string]: 700, ["--dur" as string]: "3s" }} />
            </svg>
            <span aria-hidden className="animate-drift absolute -left-4 top-8 h-3 w-3 rounded-full bg-violet-400" />
            <span aria-hidden className="animate-drift absolute right-2 top-1/3 h-2.5 w-2.5 rounded-full bg-fuchsia-400" style={{ ["--delay" as string]: "-3s" }} />
            <div className="relative grid grid-cols-2 gap-4">
              <div className="row-span-2 overflow-hidden rounded-[40%_40%_24px_24px] bg-violet-100 shadow-[0_30px_50px_-30px_rgba(76,29,149,0.6)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photos[0] || HERO} alt="" loading="lazy" className="h-full min-h-[300px] w-full object-cover sm:min-h-[380px]" />
              </div>
              <div className="overflow-hidden rounded-[24px_24px_24px_48%] bg-violet-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photos[1] || HERO} alt="" loading="lazy" className="aspect-square h-full w-full object-cover" />
              </div>
              <div className="overflow-hidden rounded-[48%_24px_24px_24px] bg-violet-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photos[2] || HERO} alt="" loading="lazy" className="aspect-square h-full w-full object-cover" />
              </div>
            </div>
            {/* Rotating badge */}
            <div className="absolute left-1/2 top-1/2 grid h-28 w-28 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white shadow-[0_18px_40px_-16px_rgba(76,29,149,0.6)]">
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full animate-[spin_18s_linear_infinite] motion-reduce:animate-none" aria-hidden>
                <defs>
                  <path id="badge-circle" d="M50 50 m -38 0 a 38 38 0 1 1 76 0 a 38 38 0 1 1 -76 0" />
                </defs>
                <text fontSize="9.2" letterSpacing="2.2" fill="#6d28d9" fontWeight="600">
                  <textPath href="#badge-circle">BOOK · BRAID · SHINE · BOOK · BRAID · </textPath>
                </text>
              </svg>
              <span className="font-brand text-lg font-medium text-charcoal">MM</span>
            </div>
          </Reveal>

          <Reveal delay={150}>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-violet-700">Why families choose us</p>
            <h2 className="mt-3 font-brand text-[2.1rem] font-medium leading-tight text-charcoal sm:text-[2.7rem]">
              Neat braids, gentle hands
            </h2>
            <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-charcoal-muted">
              Magdalene braids children and teens with patience and care, at the studio or at your home. Clean parts,
              comfortable tension and styles that last, so mornings are easier for everyone.
            </p>
            <ul className="mt-8 grid gap-x-6 gap-y-5 sm:grid-cols-2">
              {[
                ["Gentle on young edges", "Comfortable tension, no rush."],
                ["Studio or home", "We come to you when it suits you."],
                ["Book in a minute", "Pick a style and a time online."],
                ["Pay with M-PESA", "A prompt on your phone, done."],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-3.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-violet-200 bg-white font-brand text-sm font-medium text-violet-700">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>
                    <span className="block text-[15px] font-semibold text-charcoal">{t}</span>
                    <span className="block text-[13.5px] text-charcoal-muted">{d}</span>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-10 flex flex-wrap items-center gap-6">
              <Link href="/book" className="rounded-full bg-charcoal px-7 py-3 text-sm font-semibold text-white transition hover:bg-violet-700">
                Book now
              </Link>
              {waNumber && (
                <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noreferrer" className="group">
                  <span className="block text-xs text-charcoal-muted">Chat with us anytime</span>
                  <span className="block text-[15px] font-semibold tabular-nums text-charcoal group-hover:text-violet-700">{settings.phone}</span>
                </a>
              )}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Structured data: lets Google show the salon as a local business with
          hours, location and prices. */}
      <script
        type="application/ld+json"
        nonce={headers().get("x-nonce") || undefined}
        dangerouslySetInnerHTML={{ __html: jsonLd(settings, hours, services) }}
      />

      <SiteFooter
        phone={settings.phone}
        email={settings.email}
        location={settings.location}
        hours={hours}
        devWhatsapp={process.env.DEV_WHATSAPP || ""}
      />
      <WhatsAppButton phone={settings.phone} />
    </div>
  );
}

function jsonLd(
  settings: { salonName: string; phone: string; email: string; location: string },
  hours: { dayOfWeek: number; isOpen: boolean; startMin: number; endMin: number }[],
  services: { name: string; priceKes: number }[]
): string {
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  const data = {
    "@context": "https://schema.org",
    "@type": "HairSalon",
    name: settings.salonName,
    url: site || undefined,
    image: site ? `${site}/logo.jpg` : undefined,
    telephone: settings.phone || undefined,
    email: settings.email || undefined,
    priceRange: "KES",
    currenciesAccepted: "KES",
    paymentAccepted: "M-Pesa, Cash",
    address: {
      "@type": "PostalAddress",
      streetAddress: settings.location,
      addressLocality: "Nairobi",
      addressCountry: "KE",
    },
    openingHoursSpecification: hours
      .filter((h) => h.isOpen)
      .map((h) => ({
        "@type": "OpeningHoursSpecification",
        dayOfWeek: DAY_NAMES[h.dayOfWeek],
        opens: minutesToHHMM(h.startMin),
        closes: minutesToHHMM(h.endMin),
      })),
    makesOffer: services.slice(0, 30).map((s) => ({
      "@type": "Offer",
      price: s.priceKes,
      priceCurrency: "KES",
      itemOffered: { "@type": "Service", name: s.name },
    })),
  };
  // Escape "<" so client-entered text can never close the script tag.
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
