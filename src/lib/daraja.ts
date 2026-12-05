// Safaricom Daraja (M-Pesa Express / STK Push) client.
//
// Sends the M-Pesa PIN prompt straight from Safaricom, so the money lands in the
// salon's own Till (Buy Goods) or Paybill: no middleman wallet.
//
//   MPESA_CONSUMER_KEY / MPESA_CONSUMER_SECRET  Daraja app keys
//   MPESA_SHORTCODE    the BusinessShortCode Safaricom gave for M-Pesa Express.
//                      For a Till this is the store / head office number,
//                      which is often different from the till itself.
//   MPESA_TILL_NUMBER  the Till the money goes to (Buy Goods). Leave empty to
//                      pay a Paybill (the shortcode itself).
//   MPESA_PASSKEY      the M-Pesa Express passkey
//   MPESA_ENV          "production" for real money; anything else is sandbox
//   MPESA_CALLBACK_TOKEN  random text that must appear on Safaricom's callback
//
// Docs: https://developer.safaricom.co.ke (M-Pesa Express: Simulate, Query)

import { normalizeKePhone } from "./phone";

function cfg() {
  return {
    key: process.env.MPESA_CONSUMER_KEY || "",
    secret: process.env.MPESA_CONSUMER_SECRET || "",
    shortcode: (process.env.MPESA_SHORTCODE || "").trim(),
    till: (process.env.MPESA_TILL_NUMBER || "").trim(),
    passkey: process.env.MPESA_PASSKEY || "",
    token: process.env.MPESA_CALLBACK_TOKEN || "",
  };
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
}

/** True when every Daraja setting needed to send a prompt is present. */
export function darajaEnabled(): boolean {
  const c = cfg();
  return !!(c.key && c.secret && c.shortcode && c.passkey && c.token.length >= 12 && siteUrl().startsWith("https://"));
}

export function darajaMode(): "test" | "live" {
  return (process.env.MPESA_ENV || "").toLowerCase() === "production" ? "live" : "test";
}

/** The Till clients pay into (empty when paying a Paybill). */
export function darajaTill(): string {
  return cfg().till;
}

function base(): string {
  if (process.env.DARAJA_API_BASE) return process.env.DARAJA_API_BASE; // tests only
  return darajaMode() === "live" ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";
}

// Access tokens last an hour; reuse one until shortly before it expires.
let cached: { token: string; until: number } | null = null;

async function accessToken(): Promise<string | null> {
  if (cached && cached.until > Date.now()) return cached.token;
  const c = cfg();
  try {
    const res = await fetch(`${base()}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { Authorization: `Basic ${Buffer.from(`${c.key}:${c.secret}`).toString("base64")}` },
      cache: "no-store",
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      console.error("Daraja token rejected", res.status, JSON.stringify(json).slice(0, 200));
      return null;
    }
    const ttl = Math.max(60, Number(json.expires_in) || 3599);
    cached = { token: String(json.access_token), until: Date.now() + (ttl - 60) * 1000 };
    return cached.token;
  } catch (e) {
    console.error("Daraja token failed", e);
    return null;
  }
}

/** yyyyMMddHHmmss in Nairobi time, as Safaricom expects. */
function timestamp(): string {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const g = (t: string) => p.find((x) => x.type === t)?.value || "00";
  return `${g("year")}${g("month")}${g("day")}${g("hour")}${g("minute")}${g("second")}`;
}

function password(ts: string): string {
  const c = cfg();
  return Buffer.from(`${c.shortcode}${c.passkey}${ts}`).toString("base64");
}

export type DarajaState = "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED" | "TIMEOUT";

/** Maps an M-Pesa Express ResultCode to our payment states. */
export function stateForResult(code: string | number | undefined | null): DarajaState {
  const c = String(code ?? "");
  if (c === "0") return "SUCCESS";
  if (c === "1032") return "CANCELLED"; // cancelled by the user
  if (c === "1037" || c === "1019") return "TIMEOUT"; // phone unreachable / expired
  if (c === "") return "PENDING";
  return "FAILED"; // 1: insufficient funds, 2001: wrong PIN, ...
}

export type DarajaPushResult =
  | { ok: true; checkoutRequestId: string }
  | { ok: false; error: string };

/** Sends the M-Pesa PIN prompt to the client's phone. */
export async function darajaStkPush(opts: {
  amountKes: number;
  phone: string;
  accountRef: string;
}): Promise<DarajaPushResult> {
  if (!darajaEnabled()) return { ok: false, error: "M-Pesa payments are not switched on yet." };
  const phone = normalizeKePhone(opts.phone);
  if (!phone) return { ok: false, error: "Enter a valid Safaricom number, e.g. 0712 345 678." };
  const token = await accessToken();
  if (!token) return { ok: false, error: "Could not reach M-Pesa. Please try again." };

  const c = cfg();
  const ts = timestamp();
  const buyGoods = !!c.till;
  try {
    const res = await fetch(`${base()}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        BusinessShortCode: c.shortcode,
        Password: password(ts),
        Timestamp: ts,
        TransactionType: buyGoods ? "CustomerBuyGoodsOnline" : "CustomerPayBillOnline",
        Amount: Math.round(opts.amountKes),
        PartyA: phone,
        PartyB: buyGoods ? c.till : c.shortcode,
        PhoneNumber: phone,
        CallBackURL: `${siteUrl()}/api/payments/mpesa/callback?token=${encodeURIComponent(c.token)}`,
        AccountReference: opts.accountRef.replace(/[^A-Za-z0-9]/g, "").slice(0, 12) || "Booking",
        TransactionDesc: "Braiding",
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && String(json.ResponseCode) === "0" && json.CheckoutRequestID) {
      return { ok: true, checkoutRequestId: String(json.CheckoutRequestID) };
    }
    console.error("Daraja STK push rejected", res.status, JSON.stringify(json).slice(0, 300));
    const msg = (json.errorMessage || json.ResponseDescription || json.CustomerMessage) as string | undefined;
    return { ok: false, error: msg ? `M-Pesa: ${msg}` : "Could not send the M-Pesa prompt. Please try again." };
  } catch (e) {
    console.error("Daraja STK push failed", e);
    return { ok: false, error: "Could not reach M-Pesa. Please try again." };
  }
}

/** Asks Safaricom for the outcome of a prompt (used when the callback is slow). */
export async function darajaQuery(checkoutRequestId: string): Promise<{ state: DarajaState; message: string } | null> {
  if (!darajaEnabled()) return null;
  const token = await accessToken();
  if (!token) return null;
  const c = cfg();
  const ts = timestamp();
  try {
    const res = await fetch(`${base()}/mpesa/stkpushquery/v1/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        BusinessShortCode: c.shortcode,
        Password: password(ts),
        Timestamp: ts,
        CheckoutRequestID: checkoutRequestId,
      }),
    });
    const json = await res.json().catch(() => ({}));
    // While the client is still on the PIN screen Safaricom answers with an
    // error such as "The transaction is being processed".
    if (json.ResultCode === undefined || json.ResultCode === null) return { state: "PENDING", message: "" };
    return { state: stateForResult(json.ResultCode), message: String(json.ResultDesc || "") };
  } catch (e) {
    console.error("Daraja query failed", e);
    return null;
  }
}

/** The callback URL carries our secret token; reject anything else. */
export function isValidDarajaToken(given: unknown): boolean {
  const expected = cfg().token;
  if (expected.length < 12 || typeof given !== "string" || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export interface DarajaCallback {
  checkoutRequestId: string;
  state: DarajaState;
  message: string;
  amountKes: number | null;
  receipt: string | null;
}

/** Reads Safaricom's STK callback body. */
export function parseDarajaCallback(body: any): DarajaCallback | null {
  const cb = body?.Body?.stkCallback;
  if (!cb?.CheckoutRequestID) return null;
  const items: { Name: string; Value?: unknown }[] = cb.CallbackMetadata?.Item || [];
  const get = (n: string) => items.find((i) => i.Name === n)?.Value;
  const amount = get("Amount");
  return {
    checkoutRequestId: String(cb.CheckoutRequestID),
    state: stateForResult(cb.ResultCode),
    message: String(cb.ResultDesc || ""),
    amountKes: amount != null && Number.isFinite(Number(amount)) ? Number(amount) : null,
    receipt: get("MpesaReceiptNumber") != null ? String(get("MpesaReceiptNumber")) : null,
  };
}
