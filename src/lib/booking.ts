// Server-side glue between the database and the pure scheduling engine.
import { prisma } from "./prisma";
import {
  AvailabilityResult,
  computeAvailability,
  ExistingBooking,
  overlaps,
  WorkingDay,
} from "./availability";
import { customerPhoneKey, phoneVariants } from "./phone";
import { dayOfWeek, nowMinutesForDate, todayStr } from "./time";

// ── Deposit holds ─────────────────────────────────────────────────────────
// A website booking only counts once its deposit is paid. Until then it is a
// HOLD: it keeps the slot for the client while they pay (clients are told 15
// minutes; a little extra covers slow M-Pesa replies), then becomes EXPIRED and
// the time is free again. A paid deposit turns the hold into CONFIRMED.
export const HOLD_MINUTES = 20;
export const HOLD_MINUTES_SHOWN = 15;
export const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED"];

/** Prisma filter for bookings that occupy their time: active ones and fresh holds. */
export function occupyingFilter() {
  return {
    OR: [
      { status: { in: ACTIVE_STATUSES } },
      { status: "HOLD", createdAt: { gt: new Date(Date.now() - HOLD_MINUTES * 60_000) } },
    ],
  };
}

/** Marks holds nobody paid for as expired, freeing their slots. */
export async function releaseExpiredHolds(): Promise<void> {
  try {
    await prisma.appointment.updateMany({
      where: { status: "HOLD", createdAt: { lte: new Date(Date.now() - HOLD_MINUTES * 60_000) } },
      data: { status: "EXPIRED" },
    });
  } catch (e) {
    console.error("releaseExpiredHolds failed", e);
  }
}

/** Deposit for a price at the salon's deposit percentage (rounded up to whole shillings). */
export function depositFor(priceKes: number, percent: number): number {
  if (percent <= 0) return 0;
  return Math.min(priceKes, Math.ceil((priceKes * Math.min(percent, 100)) / 100));
}

export async function getSettings() {
  const s = await prisma.settings.findUnique({ where: { id: 1 } });
  // Fallback before the database is seeded. Personal details come from env,
  // never hard coded here.
  return (
    s ?? {
      id: 1,
      slotIntervalMin: 30,
      maxPerDay: 0,
      salonName: process.env.SALON_NAME || "Magdalene Medza",
      phone: process.env.WHATSAPP_NUMBER || "",
      email: process.env.OWNER_EMAIL || "",
      location: process.env.SALON_LOCATION || "",
      outcallFeeKes: 0,
      theme: "purple",
      mpesaNumber: process.env.MPESA_NUMBER || "0701508259",
      tillNumber: process.env.MPESA_TILL_NUMBER || "",
      depositPercent: 50,
    }
  );
}

/** Reserved span end of a booking = service end + its buffer. */
function reservedBookings(
  rows: { startMin: number; endMin: number; bufferMin: number; status: string }[]
): ExistingBooking[] {
  return rows.map((r) => ({
    start: r.startMin,
    end: r.endMin + r.bufferMin,
    status: r.status,
  }));
}

export async function getAvailability(
  serviceId: string,
  dateStr: string
): Promise<AvailabilityResult & { serviceName: string; durationMin: number }> {
  const [service, settings] = await Promise.all([
    prisma.service.findUnique({ where: { id: serviceId } }),
    getSettings(),
  ]);
  if (!service || !service.active) {
    return {
      open: false,
      reason: "Service unavailable",
      grid: [],
      bookableStarts: [],
      dayFull: false,
      serviceName: service?.name ?? "",
      durationMin: service?.durationMin ?? 0,
    };
  }

  const dow = dayOfWeek(dateStr);
  await releaseExpiredHolds();
  const [wh, blocked, appts] = await Promise.all([
    prisma.workingHours.findUnique({ where: { dayOfWeek: dow } }),
    prisma.blockedDate.findUnique({ where: { date: dateStr } }),
    prisma.appointment.findMany({
      where: { date: dateStr, ...occupyingFilter() },
      select: { startMin: true, endMin: true, bufferMin: true, status: true },
    }),
  ]);

  const workingDay: WorkingDay | null = wh
    ? {
        isOpen: wh.isOpen,
        startMin: wh.startMin,
        endMin: wh.endMin,
        lunchStartMin: wh.lunchStartMin,
        lunchEndMin: wh.lunchEndMin,
      }
    : null;

  const result = computeAvailability({
    dateStr,
    workingDay,
    isBlocked: !!blocked,
    blockedReason: blocked?.reason,
    durationMin: service.durationMin,
    bufferMin: service.bufferMin,
    existing: reservedBookings(appts),
    slotIntervalMin: settings.slotIntervalMin,
    maxPerDay: settings.maxPerDay,
  });

  return { ...result, serviceName: service.name, durationMin: service.durationMin };
}

export interface CreateBookingInput {
  serviceId: string;
  date: string;
  startMin: number;
  serviceType: "INCALL" | "OUTCALL";
  customer: { name: string; phone: string; email?: string };
  location?: {
    estate?: string;
    houseNumber?: string;
    mapsPin?: string;
    landmark?: string;
    travelNotes?: string;
  };
  notes?: string;
  /** Website bookings that must pay a deposit start as a HOLD. */
  requireDeposit?: boolean;
  deposit?: {
    mpesaNumber?: string;
    mpesaMessage?: string;
    amountPaid?: number;
  };
}

export type CreateBookingResult =
  | { ok: true; appointmentId: string }
  | { ok: false; error: string };

/**
 * Creates a booking with a final server-side conflict re-check so two clients
 * racing for the same slot can never both succeed.
 */
export async function createBooking(
  input: CreateBookingInput
): Promise<CreateBookingResult> {
  const service = await prisma.service.findUnique({ where: { id: input.serviceId } });
  if (!service || !service.active) return { ok: false, error: "Service not found." };

  const startMin = input.startMin;
  const endMin = startMin + service.durationMin;
  const reserved = { start: startMin, end: endMin + service.bufferMin };

  // Never accept a time that has already passed (salon time).
  if (input.date < todayStr() || startMin <= nowMinutesForDate(input.date)) {
    return { ok: false, error: "That time has already passed. Please pick a later time." };
  }

  // Validate against working hours, lunch and blocked dates.
  const dow = dayOfWeek(input.date);
  const [wh, blocked] = await Promise.all([
    prisma.workingHours.findUnique({ where: { dayOfWeek: dow } }),
    prisma.blockedDate.findUnique({ where: { date: input.date } }),
  ]);
  if (blocked) return { ok: false, error: `Unavailable: ${blocked.reason}.` };
  if (!wh || !wh.isOpen) return { ok: false, error: "We are closed on that day." };
  if (startMin < wh.startMin || endMin > wh.endMin)
    return { ok: false, error: "That time is outside working hours." };
  if (
    wh.lunchStartMin != null &&
    wh.lunchEndMin != null &&
    overlaps({ start: startMin, end: endMin }, { start: wh.lunchStartMin, end: wh.lunchEndMin })
  )
    return { ok: false, error: "That time overlaps the lunch break." };

  await releaseExpiredHolds();
  try {
    return await prisma.$transaction(async (tx) => {
      const sameDay = await tx.appointment.findMany({
        where: { date: input.date, ...occupyingFilter() },
        select: { startMin: true, endMin: true, bufferMin: true },
      });
      const clash = sameDay.some((b) =>
        overlaps(reserved, { start: b.startMin, end: b.endMin + b.bufferMin })
      );
      if (clash) {
        return { ok: false, error: "Sorry, that slot was just taken. Please pick another." };
      }

      const customer = await findOrCreateCustomer(tx, input.customer);

      const appt = await tx.appointment.create({
        data: {
          customerId: customer.id,
          serviceId: service.id,
          date: input.date,
          startMin,
          endMin,
          bufferMin: service.bufferMin,
          serviceType: input.serviceType,
          status: input.requireDeposit ? "HOLD" : "PENDING",
          paymentStatus: (input.deposit?.amountPaid || 0) > 0 ? "PARTIAL" : "UNPAID",
          // Out-call costs more than in-call. Price is decided here on the
          // server so the client can never set it.
          priceKes:
            input.serviceType === "OUTCALL"
              ? service.outCallPriceKes
              : service.priceKes,
          amountPaid: input.deposit?.amountPaid || 0,
          mpesaNumber: input.deposit?.mpesaNumber || null,
          mpesaMessage: input.deposit?.mpesaMessage || null,
          estate: input.location?.estate,
          houseNumber: input.location?.houseNumber,
          mapsPin: input.location?.mapsPin,
          landmark: input.location?.landmark,
          travelNotes: input.location?.travelNotes,
          notes: input.notes,
          source: "WEBSITE",
        },
      });

      return { ok: true, appointmentId: appt.id };
    });
  } catch (e) {
    console.error("createBooking failed", e);
    return { ok: false, error: "Could not create the booking. Please try again." };
  }
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/**
 * Finds a returning client by phone number, whatever shape it was typed in
 * ("0712…", "+254 712…", "254712…"), so their whole history stays on one
 * record. New clients are stored with the canonical number.
 */
export async function findOrCreateCustomer(
  tx: Tx | typeof prisma,
  c: { name: string; phone: string; email?: string | null }
) {
  const key = customerPhoneKey(c.phone);
  const existing = await tx.customer.findFirst({
    where: { phone: { in: phoneVariants(c.phone) } },
    orderBy: { createdAt: "asc" },
  });
  if (existing) {
    // Canonicalise an old-style number unless another record already holds it.
    const keyTaken =
      existing.phone !== key &&
      (await tx.customer.findUnique({ where: { phone: key } })) !== null;
    return tx.customer.update({
      where: { id: existing.id },
      data: {
        name: c.name || existing.name,
        email: c.email || undefined,
        phone: keyTaken ? undefined : key,
      },
    });
  }
  return tx.customer.create({
    data: { name: c.name, phone: key, email: c.email || null },
  });
}
