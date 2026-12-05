import Link from "next/link";
import LogoMark from "./LogoMark";

// Links left, the round emblem in the middle, booking on the right.
export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-violet-100/70 bg-[#f7f5fb]/85 backdrop-blur-md">
      <div className="container-px flex h-[68px] items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]">
        <nav className="hidden items-center gap-7 text-[13.5px] text-charcoal-soft md:flex">
          <Link href="/" className="font-semibold text-violet-700">
            Home
          </Link>
          <Link href="/#services" className="transition hover:text-violet-700">
            Styles
          </Link>
          <Link href="/#about" className="transition hover:text-violet-700">
            About
          </Link>
          <Link href="/#contact" className="transition hover:text-violet-700">
            Contact
          </Link>
        </nav>
        <Link href="/" className="flex min-w-0 items-center gap-2.5 md:hidden" aria-label="Magdalene Medza home">
          <LogoMark size={36} badge />
          <span className="truncate font-brand text-[17px] font-medium text-charcoal">Magdalene Medza</span>
        </Link>

        {/* Round emblem that sits over the hero, like a stamp */}
        <Link
          href="/"
          aria-label="Magdalene Medza home"
          className="relative z-10 hidden translate-y-5 rounded-full bg-[#f7f5fb] p-1.5 shadow-[0_10px_30px_-12px_rgba(76,29,149,0.45)] ring-1 ring-violet-100 md:block"
        >
          <span className="block rounded-full bg-gradient-to-br from-violet-300 to-fuchsia-200 p-[2px]">
            <span className="block rounded-full bg-white p-[3px]">
              <LogoMark size={58} badge />
            </span>
          </span>
        </Link>

        <div className="flex shrink-0 justify-end">
          <Link
            href="/book"
            className="rounded-full bg-charcoal px-4 py-2.5 text-[13px] font-semibold text-white shadow-[0_10px_24px_-12px_rgba(17,17,17,0.6)] transition hover:bg-violet-700 sm:px-5"
          >
            <span className="sm:hidden">Book now</span>
            <span className="hidden sm:inline">Book appointment</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
