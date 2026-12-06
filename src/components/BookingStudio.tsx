"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import MonthCalendar from "./MonthCalendar";
import MpesaDialog from "./MpesaDialog";
import { SlotGridSkeleton } from "./Skeleton";
import {
  addDaysStr,
  dayOfWeek,
  durationLabel,
  formatKes,
  minutesToLabel,
  prettyDate,
  shortDate,
  todayStr,
} from "@/lib/time";

export interface StudioService {
  id: string;
  name: string;
  description: string | null;
  category: string;
  priceKes: number;
  outCallPriceKes: number;
  durationMin: number;
  imageUrl: string | null;
}

interface AvailabilityResponse {
  open: boolean;
  reason?: string;
  grid: { startMin: number; endMin: number; label: string; status: string }[];
  bookableStarts: number[];
  dayFull: boolean;
  durationMin: number;
}

const CATEGORY_ORDER = ["Kids", "Teen", "Package"];
const CATEGORY_LABEL: Record<string, string> = { Kids: "Kids", Teen: "Teens", Package: "Packages" };
const SLOT_GROUPS = [
  { label: "Morning", from: 0, to: 12 * 60 },
  { label: "Afternoon", from: 12 * 60, to: 17 * 60 },
  { label: "Evening", from: 17 * 60, to: 24 * 60 },
];

const field =
  "w-full rounded-xl border border-violet-100 bg-white px-4 py-3 text-[15px] text-charcoal placeholder:text-gray-400 transition focus:border-violet-400 focus:outline-none focus:ring-4 focus:ring-violet-100";

/**
 * One-page booking: calendar and times on the left, the appointment card on the
 * right. After booking, the client pays in the M-Pesa dialog (or later).
 */
export default function BookingStudio({
  services,
  initialServiceId,
  salonName,
  salonPhone,
  location,
  openDays,
  blockedDates,
  mpesaNumber,
  tillNumber,
  stkEnabled,
  depositPercent,
}: {
  services: StudioService[];
  initialServiceId?: string;
  salonName: string;
  salonPhone: string;
  location: string;
  openDays: number[];
  blockedDates: string[];
  mpesaNumber: string;
  tillNumber: string;
  stkEnabled: boolean;
  /** % of the price paid by M-Pesa to book. 0 = no deposit needed. */
  depositPercent: number;
}) {
  const categories = useMemo(
    () => [
      ...CATEGORY_ORDER.filter((c) => services.some((s) => s.category === c)),
      ...Array.from(new Set(services.map((s) => s.category)))
        .filter((c) => !CATEGORY_ORDER.includes(c))
        .sort(),
    ],
    [services]
  );

  const dayDisabled = (d: string) =>
    d < todayStr() || !openDays.includes(dayOfWeek(d)) || blockedDates.includes(d);

  const [serviceId, setServiceId] = useState<string>(() =>
    services.some((s) => s.id === initialServiceId) ? initialServiceId! : services[0]?.id || ""
  );
  const [serviceType, setServiceType] = useState<"INCALL" | "OUTCALL">("INCALL");
  const [date, setDate] = useState<string>(() => {
    let d = todayStr();
    for (let i = 0; i < 60; i++) {
      if (!dayDisabled(d)) return d;
      d = addDaysStr(d, 1);
    }
    return todayStr();
  });
  const [startMin, setStartMin] = useState<number | null>(null);
  const [customer, setCustomer] = useState({ name: "", phone: "", email: "", notes: "" });
  const [loc, setLoc] = useState({ estate: "", houseNumber: "", landmark: "", mapsPin: "", travelNotes: "" });
  const [company, setCompany] = useState(""); // honeypot
  const [payNow, setPayNow] = useState(true);
  const requireDeposit = depositPercent > 0;

  const [avail, setAvail] = useState<AvailabilityResponse | null>(null);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [nextFree, setNextFree] = useState<string | null>(null);
  const [findingNext, setFindingNext] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<{ id: string; amount: number; held: boolean; holdUntil: number } | null>(null);
  const [paid, setPaid] = useState(false);
  const [manualCode, setManualCode] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [dialogOpen, setDialogOpen] = useState(false);
  // On first load, skip ahead to the first day that still has a free time.
  const autoJump = useRef(true);

  const service = services.find((s) => s.id === serviceId);
  const price = service ? (serviceType === "OUTCALL" ? service.outCallPriceKes : service.priceKes) : 0;
  const payNumber = mpesaNumber || "0701508259";
  // Same rounding as the server (lib/booking depositFor).
  const deposit = requireDeposit ? Math.min(price, Math.ceil((price * Math.min(depositPercent, 100)) / 100)) : 0;

  // Countdown while a held booking waits for its deposit.
  useEffect(() => {
    if (!booked?.held || paid || manualCode) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [booked, paid, manualCode]);
  const secondsLeft = booked?.held ? Math.max(0, Math.round((booked.holdUntil - now) / 1000)) : 0;
  const holdExpired = !!booked?.held && !paid && !manualCode && secondsLeft === 0;

  // Times for the chosen style and day.
  useEffect(() => {
    if (!serviceId || booked) return;
    let cancelled = false;
    setLoadingAvail(true);
    setAvail(null);
    setStartMin(null);
    fetch(`/api/availability?serviceId=${serviceId}&date=${date}`)
      .then((r) => r.json())
      .then((data) => !cancelled && setAvail(data))
      .catch(() => !cancelled && setError("Could not load times. Please refresh."))
      .finally(() => !cancelled && setLoadingAvail(false));
    return () => {
      cancelled = true;
    };
  }, [serviceId, date, booked]);

  // Nothing free on this day: find the next day that has a time.
  useEffect(() => {
    setNextFree(null);
    if (!serviceId || loadingAvail || !avail) return;
    if (avail.open && !avail.dayFull && avail.bookableStarts.length > 0) {
      autoJump.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      setFindingNext(true);
      let d = date;
      for (let i = 0; i < 21 && !cancelled; i++) {
        d = addDaysStr(d, 1);
        if (dayDisabled(d)) continue;
        try {
          const data: AvailabilityResponse = await (await fetch(`/api/availability?serviceId=${serviceId}&date=${d}`)).json();
          if (data.open && !data.dayFull && data.bookableStarts?.length) {
            if (!cancelled) {
              if (autoJump.current) setDate(d);
              else setNextFree(d);
            }
            break;
          }
        } catch {
          break;
        }
      }
      if (!cancelled) {
        setFindingNext(false);
        autoJump.current = false;
      }
    })();
    return () => {
      cancelled = true;
      setFindingNext(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avail, loadingAvail]);

  const bookable = new Set(avail?.bookableStarts ?? []);
  const outcallReady =
    loc.estate.trim().length > 1 &&
    loc.houseNumber.trim().length > 0 &&
    loc.landmark.trim().length > 1 &&
    loc.travelNotes.trim().length > 2;
  const missing = !service
    ? "Choose a style"
    : startMin == null
      ? "Pick a date and time"
      : customer.name.trim().length < 2
        ? "Add your name"
        : customer.phone.replace(/[^0-9]/g, "").length < 9
          ? "Add your phone number"
          : serviceType === "OUTCALL" && !outcallReady
            ? "Add your address"
            : null;

  async function emailOwner(paymentNote?: string) {
    const key = process.env.NEXT_PUBLIC_WEB3FORMS_KEY;
    if (!key || !service || startMin == null) return;
    const lines = [
      "You have a new booking from your website. Open your admin to review it.",
      "",
      `Service: ${service.name}`,
      `Visit: ${serviceType === "OUTCALL" ? "Home visit" : "Studio"}`,
      `When: ${prettyDate(date)} at ${minutesToLabel(startMin)}`,
      `Price: ${formatKes(price)}`,
      "",
      `Client: ${customer.name}`,
      `Phone: ${customer.phone}`,
      customer.email ? `Email: ${customer.email}` : "",
      customer.notes ? `Notes: ${customer.notes}` : "",
      paymentNote ? `\n${paymentNote}` : payNow ? "\nThe client is paying with M-Pesa now." : "\nThe client will pay later.",
      ...(serviceType === "OUTCALL"
        ? ["", `Area: ${loc.estate}`, `House: ${loc.houseNumber}`, `Landmark: ${loc.landmark}`, `Directions: ${loc.travelNotes}`, loc.mapsPin ? `Map: ${loc.mapsPin}` : ""]
        : []),
    ];
    try {
      await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: key,
          subject: `New booking: ${customer.name} booked ${service.name}`,
          from_name: "Magdalene Medza Bookings",
          email: process.env.NEXT_PUBLIC_OWNER_EMAIL || undefined,
          message: lines.filter((l) => l !== "").join("\n"),
        }),
      });
    } catch {
      // Best effort only: the booking is already saved.
    }
  }

  async function submit() {
    if (!service || startMin == null || missing) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: service.id,
          date,
          startMin,
          serviceType,
          customer: { name: customer.name, phone: customer.phone, email: customer.email },
          location: serviceType === "OUTCALL" ? loc : undefined,
          notes: customer.notes,
          company,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Booking failed. Please try again.");
        if (res.status === 409) {
          setStartMin(null);
          fetch(`/api/availability?serviceId=${service.id}&date=${date}`)
            .then((r) => r.json())
            .then(setAvail);
        }
        return;
      }
      const held = !!data.held;
      // A held booking is only announced to the owner once the deposit is in.
      if (!held) await emailOwner();
      setBooked({
        id: data.appointmentId,
        amount: held ? data.depositKes || deposit : price,
        held,
        holdUntil: Date.now() + (data.holdMinutes || 15) * 60_000,
      });
      setNow(Date.now());
      if ((held || payNow) && data.appointmentId) setDialogOpen(true);
      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        document.getElementById("appointment-card")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const StyleAndWhere = (
    <div className="grid grid-cols-2 gap-3">
      <label className="col-span-2 block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-violet-700">Style</span>
        <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={field} disabled={!!booked}>
          {categories.map((c) => (
            <optgroup key={c} label={CATEGORY_LABEL[c] || c}>
              {services
                .filter((s) => s.category === c)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {formatKes(s.priceKes)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-violet-700">Where</span>
        <select
          value={serviceType}
          onChange={(e) => setServiceType(e.target.value as "INCALL" | "OUTCALL")}
          className={field}
          disabled={!!booked}
        >
          <option value="INCALL">Studio</option>
          <option value="OUTCALL">Home visit</option>
        </select>
      </label>
      <div className="block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-violet-700">Price</span>
        <p className="rounded-xl bg-violet-50 px-4 py-3 text-[15px] font-semibold tabular-nums text-charcoal">{formatKes(price)}</p>
      </div>
    </div>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-12">
      {/* ── Left: date and time ─────────────────────────────── */}
      <div className="min-w-0 space-y-6 lg:pt-4">
        {/* Phones choose the style first */}
        <div className="reveal is-visible rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_18px_40px_-28px_rgba(76,29,149,0.45)] lg:hidden">
          {StyleAndWhere}
        </div>

        <div>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-violet-700">
            <span className="h-px w-8 bg-violet-400" /> Calendar
          </p>
          <h2 className="mt-2 font-display text-[1.7rem] font-medium text-charcoal sm:text-[2rem]">Choose your day</h2>
          {service && (
            <p className="mt-1 text-[15px] text-charcoal-muted">
              {service.name} · {durationLabel(service.durationMin)}
            </p>
          )}
        </div>

        <div className="grid gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
          <div className="rounded-3xl border border-violet-100 bg-white p-4 shadow-[0_18px_40px_-28px_rgba(76,29,149,0.45)] sm:p-5">
            <MonthCalendar value={date} onChange={setDate} isDisabled={dayDisabled} />
          </div>

          <div className="rounded-3xl border border-violet-100 bg-white p-5 shadow-[0_18px_40px_-28px_rgba(76,29,149,0.45)]">
            <div className="mb-4 flex items-baseline justify-between gap-3">
              <p className="font-display text-lg font-medium text-charcoal">{prettyDate(date)}</p>
              {avail?.open && !loadingAvail && (
                <span className="shrink-0 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-700">
                  {bookable.size} free
                </span>
              )}
            </div>

            {loadingAvail && <SlotGridSkeleton />}

            {!loadingAvail && avail && (!avail.open || avail.dayFull || bookable.size === 0) && (
              <div className="rounded-2xl bg-violet-50/60 px-4 py-8 text-center">
                <p className="font-medium text-charcoal">
                  {!avail.open ? avail.reason || "Closed on this day" : date === todayStr() ? "No times left today" : "Fully booked"}
                </p>
                {findingNext ? (
                  <p className="mt-1 text-sm text-charcoal-muted">Finding the next free day…</p>
                ) : nextFree ? (
                  <button onClick={() => setDate(nextFree)} className="btn-brand mt-4 !px-4 !py-2 text-sm">
                    Next free day: {shortDate(nextFree)}
                  </button>
                ) : (
                  <p className="mt-1 text-sm text-charcoal-muted">Pick another day.</p>
                )}
              </div>
            )}

            {!loadingAvail && avail?.open && !avail.dayFull && bookable.size > 0 && (
              <div className="space-y-5">
                {SLOT_GROUPS.map((g) => {
                  const slots = avail.grid.filter((s) => s.startMin >= g.from && s.startMin < g.to && bookable.has(s.startMin));
                  if (!slots.length) return null;
                  return (
                    <div key={g.label}>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-charcoal-muted">{g.label}</p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {slots.map((slot) => {
                          const on = startMin === slot.startMin;
                          return (
                            <button
                              key={slot.startMin}
                              disabled={!!booked}
                              onClick={() => setStartMin(slot.startMin)}
                              className={`rounded-full px-2 py-2.5 text-sm font-medium tabular-nums ring-1 transition-all duration-200 ${
                                on
                                  ? "bg-violet-600 text-white ring-violet-600 shadow-[0_8px_18px_-8px_rgba(124,58,237,0.7)]"
                                  : "bg-white text-charcoal ring-violet-100 hover:-translate-y-0.5 hover:ring-violet-400"
                              }`}
                            >
                              {slot.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Right: the appointment card ─────────────────────── */}
      <div id="appointment-card" className="scroll-mt-20 lg:-mt-[21rem]">
        <div className="rounded-[28px] border border-violet-100 bg-white/95 p-6 shadow-[0_30px_70px_-30px_rgba(76,29,149,0.55)] backdrop-blur lg:sticky lg:top-24">
          {!booked ? (
            <>
              <h2 className="text-center font-display text-[1.6rem] font-medium text-charcoal">Appointment</h2>
              <p className="mt-1 text-center text-sm text-charcoal-muted">Fill in your details and pick a time.</p>

              <div className="mt-6 space-y-3">
                <div className="hidden lg:block">{StyleAndWhere}</div>

                <input
                  className={field}
                  placeholder="Full name"
                  autoComplete="name"
                  value={customer.name}
                  onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                />
                <input
                  className={field}
                  placeholder="Phone (M-Pesa / WhatsApp)"
                  inputMode="tel"
                  autoComplete="tel"
                  value={customer.phone}
                  onChange={(e) => setCustomer({ ...customer, phone: e.target.value })}
                />
                <input
                  className={field}
                  placeholder="Email (optional)"
                  type="email"
                  autoComplete="email"
                  value={customer.email}
                  onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                />

                {serviceType === "OUTCALL" && (
                  <div className="animate-fade-up space-y-3 rounded-2xl bg-violet-50/60 p-3">
                    <p className="px-1 text-xs font-semibold uppercase tracking-wider text-violet-700">Your address</p>
                    <input className={field} placeholder="Area, e.g. Kilimani" value={loc.estate} onChange={(e) => setLoc({ ...loc, estate: e.target.value })} />
                    <input className={field} placeholder="House / apartment" value={loc.houseNumber} onChange={(e) => setLoc({ ...loc, houseNumber: e.target.value })} />
                    <input className={field} placeholder="Nearest landmark" value={loc.landmark} onChange={(e) => setLoc({ ...loc, landmark: e.target.value })} />
                    <textarea className={`${field} min-h-[70px]`} placeholder="Directions: gate, floor, who to ask for" value={loc.travelNotes} onChange={(e) => setLoc({ ...loc, travelNotes: e.target.value })} />
                    <input className={field} placeholder="Maps link (optional)" value={loc.mapsPin} onChange={(e) => setLoc({ ...loc, mapsPin: e.target.value })} />
                  </div>
                )}

                <textarea
                  className={`${field} min-h-[72px]`}
                  placeholder="Notes: hair length, colour, allergies (optional)"
                  value={customer.notes}
                  onChange={(e) => setCustomer({ ...customer, notes: e.target.value })}
                />
                {/* Honeypot: hidden from people, off-screen, not announced. */}
                <input
                  type="text"
                  name="mm_ref_code"
                  tabIndex={-1}
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore
                  aria-hidden="true"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className="absolute left-[-9999px] h-0 w-0 opacity-0"
                />
              </div>

              {/* Summary */}
              <div className="mt-5 rounded-2xl bg-gradient-to-br from-violet-50 to-fuchsia-50/60 p-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-charcoal-muted">When</span>
                  <span className="font-medium text-charcoal">
                    {startMin != null ? `${shortDate(date)} · ${minutesToLabel(startMin)}` : "Pick a time"}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-sm text-charcoal-muted">Total</span>
                  <span className="text-lg font-semibold tabular-nums text-charcoal">{formatKes(price)}</span>
                </div>
                {requireDeposit && (
                  <div className="mt-3 space-y-1.5 border-t border-violet-200/60 pt-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#00753A]">Deposit to book ({depositPercent}%)</span>
                      <span className="font-semibold tabular-nums text-[#00753A]">{formatKes(deposit)}</span>
                    </div>
                    <div className="flex items-center justify-between text-charcoal-muted">
                      <span>Balance at your appointment</span>
                      <span className="tabular-nums">{formatKes(price - deposit)}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Pay now or later (only when no deposit is required) */}
              {requireDeposit ? (
                <p className="mt-4 rounded-2xl bg-[#00A651]/[0.07] px-4 py-3 text-xs leading-relaxed text-[#00552a]">
                  Your slot is confirmed once the {formatKes(deposit)} deposit is paid with M-PESA.
                </p>
              ) : (
              <div className="mt-4 grid grid-cols-2 gap-2">
                {[
                  { v: true, t: "Pay now", d: "Lipa na M-PESA" },
                  { v: false, t: "Pay later", d: "At the studio" },
                ].map((o) => (
                  <button
                    key={o.t}
                    onClick={() => setPayNow(o.v)}
                    aria-pressed={payNow === o.v}
                    className={`rounded-2xl border-2 px-3 py-2.5 text-left transition ${
                      payNow === o.v
                        ? o.v
                          ? "border-[#00A651] bg-[#00A651]/[0.07]"
                          : "border-violet-500 bg-violet-50"
                        : "border-gray-100 hover:border-gray-200"
                    }`}
                  >
                    <span className="block text-sm font-semibold text-charcoal">{o.t}</span>
                    <span className={`block text-xs ${o.v ? "font-semibold text-[#00753A]" : "text-charcoal-muted"}`}>{o.d}</span>
                  </button>
                ))}
              </div>
              )}

              {error && <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

              <button
                onClick={submit}
                disabled={!!missing || submitting}
                className="btn-brand mt-5 w-full !rounded-2xl !py-3.5 text-[15px] disabled:!from-violet-100 disabled:!to-violet-100 disabled:!text-violet-900/60 disabled:!shadow-none disabled:!opacity-100"
              >
                {submitting
                  ? "Booking…"
                  : missing
                    ? missing
                    : requireDeposit
                      ? `Book & pay ${formatKes(deposit)} deposit`
                      : payNow
                        ? `Book & pay ${formatKes(price)}`
                        : "Book now"}
              </button>
              <p className="mt-3 text-center text-xs text-charcoal-muted">
                {location ? `${salonName} · ${location}` : salonName}
              </p>
            </>
          ) : (
            <div className="animate-pop-in text-center">
              {booked.held && !paid && !manualCode ? (
                holdExpired ? (
                  <>
                    <p className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rose-50 text-xl font-bold text-rose-600">!</p>
                    <h2 className="mt-3 font-display text-[1.6rem] font-medium text-charcoal">Hold expired</h2>
                    <p className="mt-1 text-sm text-charcoal-muted">
                      The deposit wasn&apos;t paid in time, so the slot was released. If you paid, send us the M-Pesa code on WhatsApp.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-amber-50 font-mono text-lg font-bold tabular-nums text-amber-700">
                      {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")}
                    </p>
                    <h2 className="mt-3 font-display text-[1.6rem] font-medium text-charcoal">Slot held for you</h2>
                    <p className="mt-1 text-sm text-charcoal-muted">
                      Pay the {formatKes(booked.amount)} deposit to confirm. Unpaid holds are released when the timer ends.
                    </p>
                  </>
                )
              ) : (
                <>
                  <svg viewBox="0 0 80 80" className="mx-auto h-16 w-16" aria-hidden>
                    <circle cx="40" cy="40" r="36" fill="#7c3aed" opacity="0.12" />
                    <circle cx="40" cy="40" r="28" fill="#7c3aed" />
                    <path d="M27 41 l9 9 l17 -19" fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" className="animate-draw" style={{ ["--len" as string]: 50, ["--dur" as string]: "0.6s" }} />
                  </svg>
                  <h2 className="mt-3 font-display text-[1.6rem] font-medium text-charcoal">
                    {manualCode && !paid ? "Thank you" : "You're booked"}
                  </h2>
                  <p className="mt-1 text-sm text-charcoal-muted">
                    {manualCode && !paid
                      ? "We'll confirm on WhatsApp once we see your payment."
                      : booked.held
                        ? "Deposit received. See you soon!"
                        : "We'll confirm on WhatsApp."}
                  </p>
                </>
              )}

              <dl className="mt-5 space-y-2 rounded-2xl bg-violet-50/70 p-4 text-left text-sm">
                <div className="flex justify-between gap-3"><dt className="text-charcoal-muted">Style</dt><dd className="font-medium text-charcoal">{service?.name}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-charcoal-muted">When</dt><dd className="font-medium text-charcoal">{startMin != null && `${shortDate(date)} · ${minutesToLabel(startMin)}`}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-charcoal-muted">Where</dt><dd className="font-medium text-charcoal">{serviceType === "OUTCALL" ? "Home visit" : "Studio"}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-charcoal-muted">Total</dt><dd className="font-semibold tabular-nums text-charcoal">{formatKes(price)}</dd></div>
                {booked.held && (
                  <>
                    <div className="flex justify-between gap-3"><dt className="text-[#00753A]">Deposit</dt><dd className="font-semibold tabular-nums text-[#00753A]">{formatKes(booked.amount)}{paid ? " · paid" : manualCode ? " · code sent" : ""}</dd></div>
                    <div className="flex justify-between gap-3"><dt className="text-charcoal-muted">Balance at appointment</dt><dd className="tabular-nums text-charcoal">{formatKes(price - booked.amount)}</dd></div>
                  </>
                )}
              </dl>

              {paid ? (
                <p className="mt-4 rounded-2xl bg-[#00A651]/10 px-4 py-3 text-sm font-semibold text-[#00753A]">Paid with M-PESA. Thank you!</p>
              ) : manualCode ? (
                <p className="mt-4 rounded-2xl bg-[#00A651]/10 px-4 py-3 text-sm font-semibold text-[#00753A]">M-Pesa code {manualCode} sent.</p>
              ) : holdExpired ? (
                <button
                  onClick={() => {
                    setBooked(null);
                    setStartMin(null);
                    setDialogOpen(false);
                  }}
                  className="btn-brand mt-4 w-full !rounded-2xl !py-3.5 text-[15px]"
                >
                  Book again
                </button>
              ) : (
                <button
                  onClick={() => setDialogOpen(true)}
                  className="mt-4 w-full rounded-2xl py-3.5 text-[15px] font-bold text-white shadow-[0_12px_24px_-12px_rgba(0,166,81,0.9)]"
                  style={{ background: "linear-gradient(135deg, #00A651 0%, #00753A 100%)" }}
                >
                  Pay {formatKes(booked.amount)} {booked.held ? "deposit " : ""}with M-PESA
                </button>
              )}
              <div className="mt-4 flex justify-center gap-4 text-sm">
                <a href={`https://wa.me/${salonPhone.replace(/[^0-9]/g, "")}`} target="_blank" rel="noreferrer" className="font-medium text-violet-700 hover:underline">
                  WhatsApp us
                </a>
                <Link href="/" className="font-medium text-charcoal-muted hover:text-charcoal">Back to site</Link>
              </div>
            </div>
          )}
        </div>
      </div>

      {booked && !holdExpired && (
        <MpesaDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          appointmentId={booked.id}
          amount={booked.amount}
          amountLabel={booked.held ? "Deposit to" : "Paying"}
          defaultPhone={customer.phone}
          payeeName={salonName}
          till={tillNumber}
          sendMoneyNumber={payNumber}
          stkEnabled={stkEnabled}
          collectManualCode={booked.held}
          onPaid={(receipt) => {
            setPaid(true);
            if (booked.held) void emailOwner(`Deposit of ${formatKes(booked.amount)} paid with M-Pesa${receipt ? ` (${receipt})` : ""}. Booking confirmed.`);
          }}
          onManualSubmitted={(c) => {
            setManualCode(c);
            void emailOwner(`Client says they paid the ${formatKes(booked.amount)} deposit by Buy Goods. M-Pesa code: ${c}. Please check your till, then confirm the booking in your admin.`);
          }}
        />
      )}
    </div>
  );
}
