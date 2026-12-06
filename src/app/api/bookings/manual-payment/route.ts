import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { guard } from "@/lib/rate-limit";
import { requireSameOrigin } from "@/lib/security";

export const dynamic = "force-dynamic";

const schema = z.object({
  appointmentId: z.string().regex(/^[a-z0-9]{8,40}$/i),
  // M-Pesa confirmation codes are 10 letters and digits, e.g. TKL9QW2E1R.
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8,12}$/, "Enter the M-Pesa confirmation code from your SMS."),
});

// A client who paid the deposit by hand (Lipa na M-Pesa → Buy Goods) sends the
// confirmation code. The booking moves from HOLD to PENDING so it shows in the
// admin, where the owner checks the code against the till before confirming.
// No money is recorded here: only the owner can do that.
export async function POST(req: NextRequest) {
  const csrf = requireSameOrigin(req);
  if (csrf) return csrf;
  const limited = guard(req, "manual-pay", 6, 10 * 60 * 1000);
  if (limited) return limited;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid request." }, { status: 400 });
  }
  const { appointmentId, code } = parsed.data;

  const appt = await prisma.appointment.findUnique({ where: { id: appointmentId } });
  // Holds can be claimed for an hour, so a slow manual payment is not lost.
  const fresh = appt && Date.now() - appt.createdAt.getTime() < 60 * 60_000;
  if (!appt || !fresh || (appt.status !== "HOLD" && appt.status !== "EXPIRED")) {
    return NextResponse.json({ error: "This booking can no longer be updated. Please contact us on WhatsApp." }, { status: 409 });
  }

  await prisma.appointment.update({
    where: { id: appt.id },
    data: {
      status: "PENDING",
      mpesaMessage: [appt.mpesaMessage, `Client says deposit paid by M-Pesa (Buy Goods): ${code}. Check your till.`]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 400),
    },
  });
  revalidatePath("/admin");
  revalidatePath("/admin/appointments");
  return NextResponse.json({ ok: true });
}
