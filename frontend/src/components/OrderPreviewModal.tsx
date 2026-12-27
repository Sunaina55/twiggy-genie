import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import type { Order, OrderPreview } from "../types";
import { ApiError, createOrderPreview, placeOrder } from "../lib/api";
import { formatInr, hasMissingExpiry } from "../lib/format";
import { NEUTRAL_DISH_FALLBACK, getDishImagePath } from "../lib/imageMap";

type OrderPreviewModalProps = {
  initialMaxTotal?: number | null;
  onClose: () => void;
  onOrderPlaced: (order: Order) => void;
};

export function OrderPreviewModal({
  initialMaxTotal,
  onClose,
  onOrderPlaced,
}: OrderPreviewModalProps) {
  const [maxTotalInput, setMaxTotalInput] = useState(
    initialMaxTotal != null ? String(initialMaxTotal) : ""
  );
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [confirmOverBudget, setConfirmOverBudget] = useState(false);
  const [extraStepReady, setExtraStepReady] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const loadPreview = async (cap?: number) => {
    setLoading(true);
    setError(null);
    setErrorCode(null);
    setConfirmOverBudget(false);
    setExtraStepReady(false);
    try {
      const data = await createOrderPreview(cap);
      setPreview(data);
    } catch (err) {
      setPreview(null);
      if (err instanceof ApiError) {
        setError(err.message);
        setErrorCode(err.code);
      } else {
        setError("Failed to prepare order preview.");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPreview(initialMaxTotal ?? undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!preview) return;
    const tick = () => {
      setSecondsLeft(
        Math.max(0, Math.floor((Date.parse(preview.expiresAt) - Date.now()) / 1000))
      );
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [preview]);

  const expired = preview ? hasMissingExpiry(preview.expiresAt) || secondsLeft <= 0 : false;
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  const handleApplyCap = () => {
    const trimmed = maxTotalInput.trim();
    if (!trimmed) {
      void loadPreview(undefined);
      return;
    }
    const val = Number(trimmed);
    if (!Number.isInteger(val) || val < 1) {
      setError("Spending cap must be a positive whole number in rupees.");
      return;
    }
    void loadPreview(val);
  };

  const handleConfirmPlace = async () => {
    if (!preview) return;

    if (preview.requiresExtraConfirmation && !extraStepReady) {
      setExtraStepReady(true);
      return;
    }

    setPlacing(true);
    setError(null);
    setErrorCode(null);
    try {
      const trimmed = maxTotalInput.trim();
      const parsedCap = trimmed ? Number(trimmed) : undefined;
      const order = await placeOrder({
        confirmationId: preview.confirmationId,
        confirmed: true,
        confirmExtra: preview.requiresExtraConfirmation ? extraStepReady : undefined,
        confirmOverBudget: preview.budgetExceeded ? confirmOverBudget : undefined,
        maxTotal:
          parsedCap !== undefined && Number.isInteger(parsedCap) && parsedCap > 0
            ? parsedCap
            : preview.explicitMaxTotal ?? undefined,
      });
      onOrderPlaced(order);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setErrorCode(err.code);
      } else {
        setError("Could not place order. Please try again.");
      }
    } finally {
      setPlacing(false);
    }
  };

  const canSubmit =
    Boolean(preview) &&
    !expired &&
    !placing &&
    (!preview!.budgetExceeded || confirmOverBudget);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252321]/45 p-4 backdrop-blur-xs">
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto scrollbar-thin rounded-3xl border border-[#252321]/10 bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order preview"
          className="absolute right-4 top-4 rounded-full p-1.5 text-[#252321]/50 hover:bg-[#252321]/5 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-2xl font-semibold text-[#252321]">
          Order Review
        </h2>
        <p className="mt-1 text-xs text-[#252321]/60">
          Prices and safety checks are verified directly against the server.
        </p>

        <div className="mt-4 flex items-end gap-2">
          <div className="flex-1">
            <label className="mb-1 block text-[11px] font-medium text-[#252321]/70">
              Strict spending cap (optional, ₹)
            </label>
            <input
              type="number"
              min={1}
              value={maxTotalInput}
              onChange={(e) => setMaxTotalInput(e.target.value)}
              placeholder="e.g. 400"
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/50 px-3 py-2 text-xs outline-none focus:border-[#E85D32]"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleApplyCap}
            className="rounded-xl border border-[#252321]/15 bg-white px-3 py-2 text-xs font-semibold text-[#252321]/80 hover:bg-[#FFF9F2] cursor-pointer"
          >
            Apply Cap
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#252321]/60">
            <Loader2 className="h-4 w-4 animate-spin text-[#E85D32]" />
            Validating cart & calculating ETA…
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {error && (
              <div className="rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 p-3 text-xs text-[#912D20]">
                <p className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {errorCode === "CONFIRMATION_EXPIRED"
                    ? "Preview expired"
                    : errorCode === "SPENDING_LIMIT_EXCEEDED"
                    ? "Strict spending cap exceeded"
                    : "Unable to proceed"}
                </p>
                <p className="mt-1">{error}</p>
              </div>
            )}

            {preview && (
              <>
                <div className="flex items-center justify-between rounded-2xl bg-[#FFF9F2] p-3.5 border border-[#252321]/8">
                  <div>
                    <p className="font-display text-base font-semibold text-[#252321]">
                      {preview.restaurant.name}
                    </p>
                    <p className="text-[11px] text-[#252321]/60">
                      {preview.restaurant.cuisine} · {preview.restaurant.id}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                      expired
                        ? "bg-[#B43D2C]/15 text-[#B43D2C]"
                        : "bg-white border border-[#252321]/10 text-[#252321]/70"
                    }`}
                  >
                    {expired ? "Expired" : `Expires ${mins}:${String(secs).padStart(2, "0")}`}
                  </span>
                </div>

                <ul className="divide-y divide-[#EFE4D6] text-xs">
                  {preview.items.map((item) => (
                    <li key={item.dishId} className="flex items-center justify-between gap-2.5 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={getDishImagePath(item.dishName, item.vegType)}
                          alt={item.dishName}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = NEUTRAL_DISH_FALLBACK;
                          }}
                          className="h-10 w-10 shrink-0 rounded-lg border border-[#EFE4D6] object-cover bg-[#FBF1E4]"
                        />
                        <div className="min-w-0">
                          <span className="font-medium text-[#252321]">
                            {item.quantity}× {item.dishName}
                          </span>
                          <span className="ml-1.5 font-mono text-[10px] text-[#252321]/45">
                            {item.dishId}
                          </span>
                        </div>
                      </div>
                      <span className="shrink-0 font-semibold text-[#252321]">
                        {formatInr(item.lineTotal)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="rounded-2xl border border-[#252321]/8 bg-[#FFF9F2]/50 p-3.5 space-y-1.5 text-xs">
                  {preview.delivery.etaMinutes !== null && (
                    <p className="flex items-center gap-1.5 text-[#252321]/80">
                      <Clock className="h-3.5 w-3.5 text-[#E85D32]" />
                      Estimated delivery: <strong>{preview.delivery.etaMinutes} min</strong>
                      {preview.delivery.distanceKm !== null
                        ? ` (${preview.delivery.distanceKm} km at ${preview.delivery.assumedSpeedKmh} km/h)`
                        : ""}
                    </p>
                  )}
                  {preview.delivery.isEstimatedLocation && (
                    <p className="text-[11px] text-[#252321]/55">
                      Estimated from default city-center coordinates — not an exact address.
                    </p>
                  )}
                  <div className="flex items-center justify-between border-t border-[#252321]/8 pt-2 text-sm font-semibold text-[#252321]">
                    <span>Total to pay</span>
                    <span>{formatInr(preview.total)}</span>
                  </div>
                </div>

                {preview.budgetExceeded && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[#E85D32]/30 bg-[#FFF4EC] p-3 text-xs text-[#7B3516]">
                    <input
                      type="checkbox"
                      checked={confirmOverBudget}
                      onChange={(e) => setConfirmOverBudget(e.target.checked)}
                      className="mt-0.5 accent-[#E85D32]"
                    />
                    <span>
                      This total ({formatInr(preview.total)}) exceeds my default profile
                      budget ({formatInr(preview.userBudget)}). I confirm proceeding.
                    </span>
                  </label>
                )}

                {preview.requiresExtraConfirmation && (
                  <div className="rounded-xl border border-[#E85D32]/40 bg-[#FFF4EC] p-3 text-xs text-[#7B3516]">
                    <p className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="h-4 w-4 shrink-0 text-[#E85D32]" />
                      {extraStepReady
                        ? "Step 2 of 2: Final high-value confirmation"
                        : "Step 1 of 2: High-value order (> ₹2,000)"}
                    </p>
                    <p className="mt-1 text-[11px]">
                      {extraStepReady
                        ? `Click below to explicitly confirm placing this ${formatInr(preview.total)} order.`
                        : "Orders above ₹2,000 require a second separate confirmation click before placement."}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  {expired ? (
                    <button
                      type="button"
                      onClick={() => handleApplyCap()}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E85D32] py-2.5 text-xs font-semibold text-white hover:bg-[#D44F26] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Refresh Preview
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!canSubmit}
                      onClick={handleConfirmPlace}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#E85D32] py-2.5 text-xs font-semibold text-white transition hover:bg-[#D44F26] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                    >
                      {placing ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {preview.requiresExtraConfirmation && !extraStepReady
                        ? "Continue to Final Confirmation"
                        : `Confirm & Place Order (${formatInr(preview.total)})`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="rounded-xl border border-[#252321]/15 bg-white px-4 py-2.5 text-xs font-medium text-[#252321]/75 hover:bg-[#FFF9F2] cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
