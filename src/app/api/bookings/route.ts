import { NextRequest, NextResponse } from "next/server";
import { createBooking, depositFor, getSettings, HOLD_MINUTES_SHOWN } from "@/lib/booking";
import { prisma } from "@/lib/prisma";
import { notifyBookingConfirmed } from "@/lib/notifications";
import { guard } from "@/lib/rate-limit";
import { requireSameOrigin } from "@/lib/security";
import { bookingSchema, firstError } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // Reject cross-site posts (CSRF / scripted abuse from other origins).
  const csrf = requireSameOrigin(req);
  if (csrf) return csrf;

  // Throttle: max 8 booking attempts per IP per 5 minutes.
  const blocked = guard(req, "book", 8, 5 * 60 * 1000);
  if (blocked) return blocked;

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  // Validate + sanitise everything in one pass.
  const parsed = bookingSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: firstError(parsed.error) }, { status: 400 });
  }
  const body = parsed.data;

  // Honeypot: a bot that fills the hidden field gets a fake success. The
  // attempt is still recorded (never silently lost) so the owner can restore
  // it from Admin → Appointments → Blocked if a real client was caught.
  if (body.company && body.company.length > 0) {
    try {
      const { company: _hp, ...attempt } = body;
      await prisma.notificationLog.create({
        data: {
          channel: "BLOCKED_BOOKING",
          recipient: body.customer.phone,
          subject: `Blocked booking attempt: ${body.customer.name}`,
          body: JSON.stringify(attempt),
          status: "BLOCKED",
        },
      });
    } catch (e) {
      console.error("could not record blocked booking", e);
    }
    return NextResponse.json({ ok: true, appointmentId: "skipped" });
  }

  // A deposit (Admin → Hours & settings) must be paid before the booking counts.
  const settingsNow = await getSettings();
  const requireDeposit = settingsNow.depositPercent > 0;

  const result = await createBooking({
    serviceId: body.serviceId,
    date: body.date,
    startMin: body.startMin,
    serviceType: body.serviceType,
    customer: {
      name: body.customer.name,
      phone: body.customer.phone,
      email: body.customer.email || undefined,
    },
    location: body.location,
    notes: body.notes || undefined,
    requireDeposit,
    // Self-reported payments are never trusted when a deposit is required.
    deposit: requireDeposit ? undefined : body.deposit,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 409 });
  }

  if (requireDeposit) {
    // Held, not booked yet: the client pays the deposit next.
    const appt = await prisma.appointment.findUnique({
      where: { id: result.appointmentId },
      select: { priceKes: true },
    });
    return NextResponse.json({
      ok: true,
      appointmentId: result.appointmentId,
      held: true,
      holdMinutes: HOLD_MINUTES_SHOWN,
      depositKes: appt ? depositFor(appt.priceKes, settingsNow.depositPercent) : 0,
    });
  }

  // Fire confirmation notifications (stubbed → logged).
  try {
    const [appt, settings] = await Promise.all([
      prisma.appointment.findUnique({
        where: { id: result.appointmentId },
        include: { customer: true, service: true },
      }),
      getSettings(),
    ]);
    if (appt) {
      await notifyBookingConfirmed({
        customerName: appt.customer.name,
        customerPhone: appt.customer.phone,
        customerEmail: appt.customer.email,
        serviceName: appt.service.name,
        date: appt.date,
        startMin: appt.startMin,
        serviceType: appt.serviceType,
        priceKes: appt.priceKes,
        salonName: settings.salonName,
        salonPhone: settings.phone,
        location: {
          estate: appt.estate,
          houseNumber: appt.houseNumber,
          landmark: appt.landmark,
          travelNotes: appt.travelNotes,
        },
        notes: appt.notes,
      });
    }
  } catch (e) {
    console.error("notification failed (non-fatal)", e);
  }

  return NextResponse.json({ ok: true, appointmentId: result.appointmentId });
}
