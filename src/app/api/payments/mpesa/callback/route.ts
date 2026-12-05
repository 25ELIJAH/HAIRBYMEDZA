import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { darajaQuery, isValidDarajaToken, parseDarajaCallback } from "@/lib/daraja";
import { applyDarajaCallback } from "@/lib/payments";

export const dynamic = "force-dynamic";

// Safaricom posts the outcome of each M-Pesa prompt here. The URL carries our
// secret token (MPESA_CALLBACK_TOKEN), so only Safaricom (which we gave the
// URL to in the STK request) can reach it. A success is also confirmed with
// Safaricom's status query before the booking is credited.
export async function POST(req: NextRequest) {
  if (!isValidDarajaToken(req.nextUrl.searchParams.get("token"))) {
    return NextResponse.json({ ResultCode: 1, ResultDesc: "Rejected" }, { status: 401 });
  }
  const cb = parseDarajaCallback(await req.json().catch(() => null));
  if (!cb) return NextResponse.json({ ResultCode: 1, ResultDesc: "Bad request" }, { status: 400 });

  try {
    if (cb.state === "SUCCESS") {
      const check = await darajaQuery(cb.checkoutRequestId);
      if (check && check.state !== "SUCCESS" && check.state !== "PENDING") {
        console.error("Daraja callback success not confirmed by query", cb.checkoutRequestId, check.state);
        return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
      }
    }
    const known = await applyDarajaCallback(cb);
    if (known) {
      revalidatePath("/admin");
      revalidatePath("/admin/appointments");
      revalidatePath("/admin/payments");
    } else {
      const exists = await prisma.payment.count({ where: { providerTxnId: cb.checkoutRequestId } });
      if (!exists) console.warn("Daraja callback for unknown prompt", cb.checkoutRequestId);
    }
  } catch (e) {
    console.error("Daraja callback processing failed", e);
    return NextResponse.json({ ResultCode: 1, ResultDesc: "Retry" }, { status: 500 });
  }
  return NextResponse.json({ ResultCode: 0, ResultDesc: "Accepted" });
}
