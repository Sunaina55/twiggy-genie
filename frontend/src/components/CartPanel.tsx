import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import type { Cart } from "../types";
import { formatDietLabel, formatInr } from "../lib/format";
import { NEUTRAL_DISH_FALLBACK, getDishImagePath } from "../lib/imageMap";

type CartPanelProps = {
  cart: Cart | null;
  loading: boolean;
  busyDishId: string | null;
  activeMaxTotal?: number | null;
  isAuthenticated: boolean;
  onSignIn: () => void;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onRemove: (dishId: string) => void;
  onClear: () => void;
  onReviewOrder: () => void;
  onOpenMenu?: (restaurantId: string) => void;
};

export function CartPanel({
  cart,
  loading,
  busyDishId,
  activeMaxTotal,
  isAuthenticated,
  onSignIn,
  onUpdateQty,
  onRemove,
  onClear,
  onReviewOrder,
  onOpenMenu,
}: CartPanelProps) {
  if (!isAuthenticated) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center bg-white">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FDECE3] text-[#E85D32]">
          <ShoppingBag className="h-5 w-5" />
        </div>
        <h3 className="font-display text-lg font-semibold text-[#252321]">
          Your Live Cart
        </h3>
        <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-[#6B6259]">
          Sign in to sync dishes across Genie conversations and restaurant menus.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-4 rounded-xl bg-[#E85D32] px-5 py-2 text-xs font-semibold text-white shadow-warm-sm transition hover:bg-[#D44F26] cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  const hasItems = Boolean(cart && cart.items.length > 0);
  const budgetCap = activeMaxTotal ?? cart?.userBudget ?? 500;
  const budgetRatio = cart
    ? Math.min(100, Math.round((cart.total / Math.max(1, budgetCap)) * 100))
    : 0;
  const remaining = cart ? budgetCap - cart.total : budgetCap;
  const overExplicitCap =
    activeMaxTotal != null && cart != null && cart.total > activeMaxTotal;

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex items-center justify-between border-b border-[#EFE4D6] px-4 py-3.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#FDECE3] text-[#E85D32]">
            <ShoppingBag className="h-3.5 w-3.5" />
          </span>
          <h3 className="font-display text-[17px] font-semibold text-[#252321]">
            Live Cart
          </h3>
          {hasItems && cart && (
            <span className="rounded-full bg-[#E85D32] px-2 py-0.5 text-[10px] font-bold text-white">
              {cart.itemCount}
            </span>
          )}
        </div>
        {hasItems && (
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] font-medium text-[#6B6259] hover:text-[#B43D2C] transition cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-4">
        {loading && !cart ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-[#FBF1E4]" />
            ))}
          </div>
        ) : !hasItems || !cart ? (
          <div className="flex h-full min-h-[190px] flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF9F2] border border-[#EFE4D6]">
              <ShoppingBag className="h-6 w-6 text-[#6B6259]/40" />
            </div>
            <p className="font-display text-base font-semibold text-[#252321]/85">
              Your bag is empty
            </p>
            <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-[#6B6259]">
              Ask Genie for a craving or pick a dish from any open kitchen.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.restaurant && (
              <div className="flex items-start justify-between gap-2 rounded-2xl bg-[#FFF9F2] p-3 border border-[#EFE4D6]">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenMenu?.(cart.restaurant!.id)}
                    className="truncate text-left font-display text-sm font-semibold text-[#252321] hover:text-[#E85D32] transition cursor-pointer"
                  >
                    {cart.restaurant.name}
                  </button>
                  <p className="text-[11px] text-[#6B6259]">
                    {cart.restaurant.cuisine} ·{" "}
                    <span className="font-mono text-[10px]">{cart.restaurant.id}</span>
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    cart.restaurant.isOpen
                      ? "bg-[#819B83]/20 text-[#3F5741]"
                      : "bg-[#B43D2C]/15 text-[#912D20]"
                  }`}
                >
                  {cart.restaurant.isOpen ? "Open" : "Closed"}
                </span>
              </div>
            )}

            {cart.safetyChecks.issues.length > 0 && (
              <div className="rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 p-2.5 text-[11px] text-[#912D20]">
                <p className="mb-1 flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Safety issue
                </p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {cart.safetyChecks.issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <ul className="divide-y divide-[#EFE4D6]">
              {cart.items.map((item) => {
                const isBusy = busyDishId === item.dishId;
                return (
                  <li key={item.dishId} className="py-3 first:pt-0">
                    <div className="flex gap-2.5">
                      {/* Relevant local food thumbnail */}
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#EFE4D6] bg-[#FBF1E4]">
                        <img
                          src={getDishImagePath(item.dishName, item.vegType)}
                          alt={item.dishName}
                          onError={(e) => {
                            e.currentTarget.src = NEUTRAL_DISH_FALLBACK;
                          }}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#252321] leading-snug">
                              {item.dishName}
                            </p>
                            <p className="mt-0.5 text-[10px] text-[#6B6259]">
                              <span className="font-mono">{item.dishId}</span> ·{" "}
                              {formatDietLabel(item.jainFriendly ? "jain" : item.vegType)} ·{" "}
                              {formatInr(item.unitPrice)}
                            </p>
                          </div>
                          <span className="shrink-0 text-xs font-semibold text-[#252321]">
                            {formatInr(item.lineTotal)}
                          </span>
                        </div>

                        <div className="mt-2 flex items-center justify-between">
                          <div className="inline-flex items-center rounded-lg border border-[#EFE4D6] bg-[#FFF9F2]">
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Decrease ${item.dishName}`}
                              onClick={() =>
                                item.quantity <= 1
                                  ? onRemove(item.dishId)
                                  : onUpdateQty(item.dishId, item.quantity - 1)
                              }
                              className="p-1.5 text-[#252321]/70 hover:text-[#E85D32] disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="min-w-[22px] text-center text-xs font-semibold text-[#252321]">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Increase ${item.dishName}`}
                              onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                              className="p-1.5 text-[#252321]/70 hover:text-[#E85D32] disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            aria-label={`Remove ${item.dishName}`}
                            onClick={() => onRemove(item.dishId)}
                            className="rounded-lg p-1.5 text-[#6B6259]/60 hover:bg-[#B43D2C]/8 hover:text-[#B43D2C] disabled:opacity-40 transition cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      {hasItems && cart && (
        <div className="border-t border-[#EFE4D6] bg-[#FFFBF6] p-4 space-y-3">
          {/* Attractive Budget Progress Indicator */}
          <div className="rounded-2xl border border-[#EFE4D6] bg-white p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#6B6259]">
                {activeMaxTotal != null ? "Strict cap" : "Budget"}:{" "}
                <strong className="text-[#252321]">{formatInr(budgetCap)}</strong>
              </span>
              <span
                className={`font-semibold ${
                  overExplicitCap
                    ? "text-[#B43D2C]"
                    : cart.budgetExceeded
                    ? "text-[#C8461E]"
                    : "text-[#49634B]"
                }`}
              >
                {remaining >= 0
                  ? `${formatInr(remaining)} left`
                  : `${formatInr(Math.abs(remaining))} over`}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#FBF1E4]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  overExplicitCap
                    ? "bg-[#B43D2C]"
                    : cart.budgetExceeded
                    ? "bg-gradient-to-r from-[#E85D32] to-[#C8461E]"
                    : "bg-gradient-to-r from-[#819B83] to-[#5F8062]"
                }`}
                style={{ width: `${budgetRatio}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-[#6B6259]/80">
              <span>{formatInr(cart.total)} used</span>
              <span>{budgetRatio}%</span>
            </div>
          </div>

          {cart.requiresExtraConfirmation && (
            <p className="flex items-center gap-1.5 rounded-xl bg-[#FDECE3] border border-[#E85D32]/25 px-2.5 py-2 text-[11px] font-medium text-[#9A421C]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#E85D32]" />
              Above ₹2,000 — requires two separate confirmations.
            </p>
          )}

          {cart.delivery && cart.delivery.etaMinutes !== null && (
            <div className="flex items-start justify-between gap-2 text-[11px] text-[#6B6259]">
              <span className="inline-flex items-center gap-1 font-medium text-[#252321]/85">
                <Clock className="h-3.5 w-3.5 text-[#E85D32]" />
                {cart.delivery.etaMinutes} min est.
                {cart.delivery.distanceKm !== null ? ` · ${cart.delivery.distanceKm} km` : ""}
              </span>
              {cart.delivery.isEstimatedLocation && (
                <span className="text-[10px] text-[#6B6259]/75 text-right">
                  City-center estimate
                </span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[#EFE4D6] pt-2.5 text-sm font-semibold text-[#252321]">
            <span>Total</span>
            <span className="font-display text-lg">{formatInr(cart.total)}</span>
          </div>

          <button
            type="button"
            disabled={!cart.safetyChecks.restaurantOpen || !cart.safetyChecks.allCompatible}
            onClick={onReviewOrder}
            className="w-full rounded-xl bg-[#E85D32] py-2.5 text-xs font-semibold text-white shadow-warm-sm transition hover:bg-[#D44F26] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            Review Order
          </button>
        </div>
      )}
    </div>
  );
}
