"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatKes } from "@/lib/time";

// Safaricom / M-PESA brand greens.
const GREEN = "#00A651";
const GREEN_DARK = "#00753A";

type Stage = "enter" | "sending" | "waiting" | "paid" | "failed" | "manual";

/**
 * Premium "Lipa na M-PESA" dialog. Sends the M-Pesa PIN prompt to the
 * client's phone (paid into the salon's Till when Daraja is set up), follows
 * the payment until it settles, and always offers the manual Buy Goods route.
 */
export default function MpesaDialog({
  open,
  onClose,
  appointmentId,
  amount,
  defaultPhone,
  payeeName,
  till,
  sendMoneyNumber,
  stkEnabled,
  onPaid,
  amountLabel = "Paying",
  collectManualCode = false,
  onManualSubmitted,
}: {
  open: boolean;
  onClose: () => void;
  appointmentId: string;
  amount: number;
  defaultPhone: string;
  payeeName: string;
  /** Lipa na M-Pesa Buy Goods till. Empty when there is none. */
  till: string;
  /** Fallback when there is no till: Send Money to this number. */
  sendMoneyNumber: string;
  stkEnabled: boolean;
  onPaid?: (receipt: string | null) => void;
  /** Small label above the payee, e.g. "Deposit". */
  amountLabel?: string;
  /** Ask a client who paid by hand for their M-Pesa code (deposit holds). */
  collectManualCode?: boolean;
  onManualSubmitted?: (code: string) => void;
}) {
  const [stage, setStage] = useState<Stage>(stkEnabled ? "enter" : "manual");
  const [phone, setPhone] = useState(defaultPhone);
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [waitKey, setWaitKey] = useState(0);
  const [code, setCode] = useState("");
  const [codeState, setCodeState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [codeError, setCodeError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  // Keyboard: Escape closes (except mid-payment); focus starts on Close.
  useEffect(() => {
    if (!open) return;
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && stage !== "sending") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, stage, onClose]);

  const poll = useCallback(
    (paymentId: string, startedAt: number) => {
      timer.current = setTimeout(async () => {
        try {
          const r = await fetch(`/api/payments/status?id=${paymentId}`, { cache: "no-store" });
          const data = await r.json();
          if (r.ok && data.status && data.status !== "PENDING") {
            if (data.status === "SUCCESS") {
              setReceipt(data.receiptNumber || null);
              setStage("paid");
              onPaid?.(data.receiptNumber || null);
            } else {
              setMessage(data.message || "The payment did not go through.");
              setStage("failed");
            }
            return;
          }
        } catch {
          // network blip: keep polling
        }
        if (Date.now() - startedAt > 3.5 * 60_000) {
          setMessage("No reply from M-Pesa yet. If you were charged, it will still show on your booking.");
          setStage("failed");
          return;
        }
        poll(paymentId, startedAt);
      }, 3500);
    },
    [onPaid]
  );

  async function send() {
    stop();
    setStage("sending");
    setMessage("");
    try {
      const r = await fetch("/api/payments/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId, phone }),
      });
      const data = await r.json();
      if (!r.ok) {
        setMessage(data.error || "Could not send the payment prompt.");
        setStage("failed");
        return;
      }
      setWaitKey((k) => k + 1);
      setStage("waiting");
      poll(data.paymentId, Date.now());
    } catch {
      setMessage("Network error. Please try again.");
      setStage("failed");
    }
  }

  async function submitCode() {
    setCodeState("sending");
    setCodeError("");
    try {
      const r = await fetch("/api/bookings/manual-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appointmentId, code }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setCodeError(data.error || "Could not send the code. Please try again.");
        setCodeState("error");
        return;
      }
      setCodeState("sent");
      onManualSubmitted?.(code.trim().toUpperCase());
    } catch {
      setCodeError("Network error. Please try again.");
      setCodeState("error");
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  if (!open) return null;

  const phoneOk = phone.replace(/[^0-9]/g, "").length >= 9;
  const payTarget = till ? `Till ${till}` : `M-Pesa ${sendMoneyNumber}`;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="mpesa-title">
      <button
        aria-label="Close"
        tabIndex={-1}
        className="animate-backdrop-in absolute inset-0 bg-[#0b1a12]/60 backdrop-blur-sm"
        onClick={() => stage !== "sending" && onClose()}
      />

      <div className="animate-pop-in relative w-full max-w-[26rem] overflow-hidden rounded-t-[28px] bg-white shadow-[0_30px_80px_-20px_rgba(0,60,30,0.55)] sm:rounded-[28px]">
        {/* Header in Safaricom green, with soft moving circles */}
        <div
          className="relative overflow-hidden px-6 pb-7 pt-5 text-white"
          style={{ background: `linear-gradient(135deg, ${GREEN} 0%, ${GREEN_DARK} 100%)` }}
        >
          <span aria-hidden className="animate-drift absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
          <span aria-hidden className="animate-drift absolute -bottom-16 left-10 h-36 w-36 rounded-full bg-white/[0.07]" style={{ ["--dur" as string]: "12s" }} />
          <div className="relative flex items-center justify-between">
            <p className="text-[13px] font-semibold uppercase tracking-[0.2em] text-white/80">Lipa na</p>
            <button
              ref={closeBtn}
              onClick={onClose}
              disabled={stage === "sending"}
              className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              Close
            </button>
          </div>
          <p id="mpesa-title" className="relative mt-1 text-[28px] font-black italic leading-none tracking-tight">
            M<span className="text-[#ffd400]">-</span>PESA
          </p>
          <div className="relative mt-5 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-white/75">{amountLabel}</p>
              <p className="truncate text-sm font-semibold">{payeeName}</p>
              <p className="text-xs tabular-nums text-white/75">{payTarget}</p>
            </div>
            <p className="shrink-0 text-[30px] font-bold leading-none tabular-nums">{formatKes(amount)}</p>
          </div>
        </div>

        <div className="px-6 pb-6 pt-5">
          {/* 1. Number */}
          {(stage === "enter" || stage === "sending") && (
            <div className="animate-fade-up">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-charcoal">Your M-Pesa number</span>
                <span className="flex items-center overflow-hidden rounded-2xl border-2 border-gray-200 bg-white transition focus-within:border-[#00A651] focus-within:ring-4 focus-within:ring-[#00A651]/15">
                  <span className="border-r border-gray-200 bg-gray-50 px-3.5 py-3 text-sm font-semibold text-charcoal-soft">KE</span>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="07XX XXX XXX"
                    disabled={stage === "sending"}
                    className="min-w-0 flex-1 bg-transparent px-3.5 py-3 text-base font-medium tabular-nums text-charcoal outline-none"
                  />
                </span>
              </label>
              <button
                onClick={send}
                disabled={!phoneOk || stage === "sending"}
                className="mt-4 w-full rounded-2xl py-3.5 text-[15px] font-bold text-white shadow-[0_12px_24px_-12px_rgba(0,166,81,0.9)] transition hover:brightness-105 disabled:opacity-60"
                style={{ background: `linear-gradient(135deg, ${GREEN} 0%, ${GREEN_DARK} 100%)` }}
              >
                {stage === "sending" ? "Sending prompt…" : `Send prompt · ${formatKes(amount)}`}
              </button>
              <p className="mt-3 text-center text-xs text-charcoal-muted">
                A PIN request pops up on your phone. Nothing is taken until you enter your PIN.
              </p>
              <button onClick={() => setStage("manual")} className="mt-3 w-full text-center text-xs font-semibold text-[#00753A] hover:underline">
                Pay manually with {till ? "Buy Goods" : "Send Money"} instead
              </button>
            </div>
          )}

          {/* 2. Waiting for the PIN */}
          {stage === "waiting" && (
            <div className="animate-fade-up text-center">
              <div className="relative mx-auto mt-1 grid h-28 w-28 place-items-center">
                <span className="animate-ring-pulse absolute inset-3 rounded-full bg-[#00A651]/25" />
                <span className="animate-ring-pulse-delay absolute inset-3 rounded-full bg-[#00A651]/25" />
                {/* A phone drawn with CSS */}
                <span className="relative block h-[70px] w-[40px] rounded-[10px] border-[3px] border-[#00753A] bg-white shadow-md">
                  <span className="absolute left-1/2 top-1 h-[3px] w-3 -translate-x-1/2 rounded-full bg-[#00753A]/40" />
                  <span className="absolute inset-x-[5px] top-3 bottom-3 rounded-[4px] bg-[#00A651]/15" />
                  <span className="absolute inset-x-[9px] top-[26px] h-[3px] rounded-full bg-[#00A651]" />
                  <span className="absolute inset-x-[9px] top-[33px] h-[3px] rounded-full bg-[#00A651]/50" />
                </span>
              </div>
              <p className="mt-3 text-lg font-bold text-charcoal">Check your phone</p>
              <p className="mt-1 text-sm text-charcoal-muted">Enter your M-Pesa PIN to pay {formatKes(amount)}.</p>
              <ol className="mx-auto mt-4 grid max-w-xs grid-cols-3 gap-2 text-[11px] font-medium text-charcoal-soft">
                {["Prompt sent", "Enter PIN", "Confirmed"].map((t, i) => (
                  <li key={t} className="flex flex-col items-center gap-1.5">
                    <span
                      className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${
                        i === 0 ? "bg-[#00A651] text-white" : i === 1 ? "animate-pulse bg-[#00A651]/20 text-[#00753A]" : "bg-gray-100 text-gray-400"
                      }`}
                    >
                      {i + 1}
                    </span>
                    {t}
                  </li>
                ))}
              </ol>
              <div className="mt-5 h-1 overflow-hidden rounded-full bg-gray-100">
                <div
                  key={waitKey}
                  className="h-full origin-left rounded-full bg-[#00A651]"
                  style={{ animation: "countdown 90s linear forwards" }}
                />
              </div>
              <button onClick={send} className="mt-4 text-xs font-semibold text-[#00753A] hover:underline">
                No prompt? Send it again
              </button>
            </div>
          )}

          {/* 3. Paid */}
          {stage === "paid" && (
            <div className="animate-fade-up text-center">
              <svg viewBox="0 0 80 80" className="mx-auto h-20 w-20" aria-hidden>
                <circle cx="40" cy="40" r="36" fill={GREEN} opacity="0.12" />
                <circle cx="40" cy="40" r="28" fill={GREEN} />
                <path
                  d="M27 41 l9 9 l17 -19"
                  fill="none"
                  stroke="white"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="animate-draw"
                  style={{ ["--len" as string]: 50, ["--dur" as string]: "0.6s", ["--delay" as string]: "0.15s" }}
                />
              </svg>
              <p className="mt-3 text-xl font-bold text-charcoal">Payment received</p>
              <p className="mt-1 text-sm text-charcoal-muted">{formatKes(amount)} paid. Your slot is secured.</p>
              {receipt && (
                <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-[#00A651]/10 px-4 py-1.5 text-xs font-semibold text-[#00753A]">
                  M-Pesa receipt <span className="font-mono tracking-wider">{receipt}</span>
                </p>
              )}
              <button
                onClick={onClose}
                className="mt-5 w-full rounded-2xl py-3.5 text-[15px] font-bold text-white"
                style={{ background: `linear-gradient(135deg, ${GREEN} 0%, ${GREEN_DARK} 100%)` }}
              >
                Done
              </button>
            </div>
          )}

          {/* 4. Did not go through */}
          {stage === "failed" && (
            <div className="animate-fade-up text-center">
              <p className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-rose-50 text-2xl font-bold text-rose-600">!</p>
              <p className="mt-3 text-lg font-bold text-charcoal">Not paid yet</p>
              <p className="mt-1 text-sm text-charcoal-muted">{message}</p>
              <div className="mt-5 grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => setStage("enter")}
                  className="rounded-2xl py-3 text-sm font-bold text-white"
                  style={{ background: `linear-gradient(135deg, ${GREEN} 0%, ${GREEN_DARK} 100%)` }}
                >
                  Try again
                </button>
                <button onClick={() => setStage("manual")} className="rounded-2xl border-2 border-gray-200 py-3 text-sm font-bold text-charcoal hover:border-[#00A651]">
                  Pay manually
                </button>
              </div>
            </div>
          )}

          {/* 5. Manual Lipa na M-Pesa */}
          {stage === "manual" && (
            <div className="animate-fade-up">
              <p className="text-sm font-semibold text-charcoal">On your phone</p>
              <ol className="mt-3 space-y-2.5">
                {(till
                  ? ["Open M-PESA", "Lipa na M-PESA", "Buy Goods and Services", `Till number ${till}`, `Amount ${formatKes(amount)}`, "Enter your PIN and send"]
                  : ["Open M-PESA", "Send Money", `Number ${sendMoneyNumber}`, `Amount ${formatKes(amount)}`, "Enter your PIN and send"]
                ).map((t, i) => (
                  <li key={t} className="flex items-center gap-3 text-sm text-charcoal">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#00A651]/15 text-[11px] font-bold text-[#00753A]">
                      {i + 1}
                    </span>
                    {t}
                  </li>
                ))}
              </ol>
              <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-[#00A651]/40 bg-[#00A651]/[0.06] px-4 py-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#00753A]">
                    {till ? "Till number" : "M-Pesa number"}
                  </p>
                  <p className="text-2xl font-bold tabular-nums tracking-wider text-charcoal">{till || sendMoneyNumber}</p>
                </div>
                <button
                  onClick={() => copy(till || sendMoneyNumber)}
                  className="rounded-full px-4 py-2 text-xs font-bold text-white"
                  style={{ background: GREEN }}
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              {collectManualCode ? (
                codeState === "sent" ? (
                  <p className="mt-4 rounded-2xl bg-[#00A651]/10 px-4 py-3 text-sm font-semibold text-[#00753A]">
                    Code received. Magdalene confirms your booking once she sees the payment.
                  </p>
                ) : (
                  <div className="mt-4">
                    <label className="block">
                      <span className="mb-1.5 block text-sm font-medium text-charcoal">After paying, enter the M-Pesa code</span>
                      <span className="flex gap-2">
                        <input
                          value={code}
                          onChange={(e) => setCode(e.target.value.toUpperCase())}
                          placeholder="e.g. TKL9QW2E1R"
                          autoCapitalize="characters"
                          maxLength={12}
                          className="min-w-0 flex-1 rounded-2xl border-2 border-gray-200 px-3.5 py-3 font-mono text-[15px] tracking-wider text-charcoal outline-none focus:border-[#00A651] focus:ring-4 focus:ring-[#00A651]/15"
                        />
                        <button
                          onClick={submitCode}
                          disabled={code.trim().length < 8 || codeState === "sending"}
                          className="shrink-0 rounded-2xl px-4 text-sm font-bold text-white disabled:opacity-50"
                          style={{ background: GREEN }}
                        >
                          {codeState === "sending" ? "Sending…" : "Send"}
                        </button>
                      </span>
                    </label>
                    {codeState === "error" && <p className="mt-2 text-xs font-medium text-rose-600">{codeError}</p>}
                  </div>
                )
              ) : (
                <p className="mt-3 text-xs text-charcoal-muted">
                  Your booking is saved. Magdalene confirms it once your payment arrives.
                </p>
              )}
              <div className={`mt-4 grid gap-2.5 ${stkEnabled ? "grid-cols-2" : "grid-cols-1"}`}>
                {stkEnabled && (
                  <button onClick={() => setStage("enter")} className="rounded-2xl border-2 border-gray-200 py-3 text-sm font-bold text-charcoal hover:border-[#00A651]">
                    Use the prompt
                  </button>
                )}
                <button
                  onClick={onClose}
                  className="rounded-2xl py-3 text-sm font-bold text-white"
                  style={{ background: `linear-gradient(135deg, ${GREEN} 0%, ${GREEN_DARK} 100%)` }}
                >
                  {collectManualCode && codeState !== "sent" ? "Close" : "Done"}
                </button>
              </div>
            </div>
          )}

          <p className="mt-5 text-center text-[11px] text-charcoal-muted">Secured by Safaricom M-PESA</p>
        </div>
      </div>
    </div>
  );
}
