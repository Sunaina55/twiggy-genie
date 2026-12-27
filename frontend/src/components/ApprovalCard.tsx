import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from "lucide-react";
import type { ApprovalPrompt } from "../types";
import { formatInr, hasMissingExpiry } from "../lib/format";
import { NEUTRAL_DISH_FALLBACK, getDishImagePath } from "../lib/imageMap";

type ApprovalCardProps = {
  approval: ApprovalPrompt;
  disabled: boolean;
  onRespond: (message: string) => void;
};

export function ApprovalCard({ approval, disabled, onRespond }: ApprovalCardProps) {
  const [expired, setExpired] = useState(() => hasMissingExpiry(approval.expiresAt));
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((Date.parse(approval.expiresAt) - Date.now()) / 1000))
  );

  useEffect(() => {
    const tick = () => {
      const remaining = Math.floor((Date.parse(approval.expiresAt) - Date.now()) / 1000);
      if (remaining <= 0) {
        setSecondsLeft(0);
        setExpired(true);
      } else {
        setSecondsLeft(remaining);
        setExpired(false);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [approval.expiresAt]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const isExtraStage = approval.stage === "awaiting_extra";

  return (
    <div
      className={`mt-3 rounded-2xl border p-4 shadow-warm-sm ${
        isExtraStage
          ? "border-[#E85D32]/45 bg-[#FDECE3]/65"
          : "border-[#819B83]/40 bg-[#F4F8F4]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          {isExtraStage ? (
            <ShieldAlert className="h-4 w-4 text-[#E85D32]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-[#557458]" />
          )}
          <h4 className="font-display text-sm font-semibold text-[#252321]">
            {isExtraStage
              ? "Step 2 of 2: High-value confirmation required"
              : approval.requiresExtraConfirmation
              ? "Step 1 of 2: Review high-value order"
              : "Confirm your order"}
          </h4>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            expired
              ? "bg-[#B43D2C]/15 text-[#B43D2C]"
              : "bg-white text-[#252321]/70 border border-[#252321]/10"
          }`}
        >
          {expired ? "Expired" : `${mins}:${String(secs).padStart(2, "0")} left`}
        </span>
      </div>

      <p className="mt-1 text-xs text-[#252321]/70">
        {approval.restaurantName} · Confirmation{" "}
        <code className="font-mono text-[10px]">{approval.confirmationId.slice(0, 8)}</code>
      </p>

      <ul className="mt-2.5 space-y-1.5 border-y border-[#EFE4D6] py-2 text-xs">
        {approval.items.map((item) => (
          <li key={item.dishId} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={getDishImagePath(item.dishName)}
                alt={item.dishName}
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.src = NEUTRAL_DISH_FALLBACK;
                }}
                className="h-9 w-9 shrink-0 rounded-lg border border-[#EFE4D6] object-cover bg-[#FBF1E4]"
              />
              <span className="truncate text-[#252321]/85">
                {item.quantity}× {item.dishName}{" "}
                <span className="font-mono text-[10px] text-[#252321]/45">
                  {item.dishId}
                </span>
              </span>
            </div>
            <span className="shrink-0 font-medium text-[#252321]">
              {formatInr(item.lineTotal)}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-2 flex items-center justify-between text-sm font-semibold text-[#252321]">
        <span>Total</span>
        <span>{formatInr(approval.total)}</span>
      </div>

      {(approval.budgetExceeded || approval.requiresExtraConfirmation || approval.explicitMaxTotal !== null) && (
        <div className="mt-2.5 space-y-1">
          {approval.explicitMaxTotal !== null && (
            <p className="text-[11px] text-[#252321]/70">
              Strict spending cap: <strong>{formatInr(approval.explicitMaxTotal)}</strong>
            </p>
          )}
          {approval.budgetExceeded && (
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A421C]">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Exceeds your default profile budget ({formatInr(approval.userBudget)}).
            </p>
          )}
          {approval.requiresExtraConfirmation && (
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-[#9A421C]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              Orders above ₹2,000 require two separate explicit approvals.
            </p>
          )}
        </div>
      )}

      {expired ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onRespond("Please preview my order again.")}
          className="mt-3 w-full rounded-xl border border-[#E85D32] bg-white px-3 py-2 text-xs font-semibold text-[#E85D32] hover:bg-[#E85D32] hover:text-white disabled:opacity-50 cursor-pointer"
        >
          Preview expired — request a fresh preview
        </button>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() =>
              onRespond(
                isExtraStage
                  ? "Yes, I confirm this high-value order"
                  : approval.requiresExtraConfirmation
                  ? "Yes"
                  : "Yes, place the order."
              )
            }
            className="flex-1 rounded-xl bg-[#E85D32] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#D44F26] disabled:opacity-50 cursor-pointer"
          >
            {isExtraStage
              ? `Confirm ${formatInr(approval.total)} & Place Order`
              : approval.requiresExtraConfirmation
              ? "Approve Step 1"
              : `Confirm & Place (${formatInr(approval.total)})`}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRespond("Cancel")}
            className="inline-flex items-center gap-1 rounded-xl border border-[#252321]/15 bg-white px-3 py-2 text-xs font-medium text-[#252321]/75 hover:bg-[#252321]/[0.04] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
