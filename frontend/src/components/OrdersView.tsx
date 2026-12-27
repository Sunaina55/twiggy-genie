import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Clock,
  Loader2,
  Package,
  RefreshCw,
  XCircle,
} from "lucide-react";
import type { Order, OrderStatus } from "../types";
import { ApiError, cancelOrder, fetchOrders } from "../lib/api";
import {
  formatDateTime,
  formatInr,
  formatOrderStatus,
} from "../lib/format";
import { NEUTRAL_DISH_FALLBACK, getDishImagePath } from "../lib/imageMap";

const PIPELINE: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const CANCELLABLE: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING"];

type OrdersViewProps = {
  isAuthenticated: boolean;
  onRequireAuth: () => void;
};

export function OrdersView({ isAuthenticated, onRequireAuth }: OrdersViewProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchOrders(30, 0);
      setOrders(res.orders);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void load(false);
  }, [load]);

  // Server-backed polling while any order is still active (NO frontend simulation)
  useEffect(() => {
    if (!isAuthenticated) return;
    const hasActive = orders.some(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!hasActive) return;

    const id = window.setInterval(() => {
      void load(true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [orders, isAuthenticated, load]);

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    setError(null);
    try {
      const updated = await cancelOrder(orderId, "Cancelled by user");
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel order.");
      void load(true);
    } finally {
      setCancellingId(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-20 text-center">
        <Package className="mb-3 h-10 w-10 text-[#E85D32]/70" />
        <h2 className="font-display text-2xl font-semibold text-[#252321]">
          Track your orders
        </h2>
        <p className="mt-1 text-sm text-[#252321]/60">
          Sign in to view live order tracking and past order history.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 rounded-xl bg-[#E85D32] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D44F26] cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 pb-28 lg:pb-10">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#252321]">
            Orders & Tracking
          </h1>
          <p className="mt-1 text-xs text-[#252321]/60">
            Status updates poll the server automatically every 5 seconds for active orders.
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing || loading}
          onClick={() => void load(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#252321]/12 bg-white px-3 py-2 text-xs font-semibold text-[#252321]/80 hover:border-[#E85D32]/40 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-[#E85D32]" : ""}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 px-3.5 py-2.5 text-xs text-[#912D20]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-[#252321]/60">
          <Loader2 className="h-4 w-4 animate-spin text-[#E85D32]" />
          Loading orders…
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-[#252321]/8 bg-white p-12 text-center">
          <Package className="mx-auto mb-3 h-9 w-9 text-[#252321]/25" />
          <p className="font-display text-lg font-semibold text-[#252321]">
            No orders yet
          </p>
          <p className="mt-1 text-xs text-[#252321]/60">
            Ask Genie for dinner ideas or browse a menu to place your first order.
          </p>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          {orders.map((order) => {
            const isCancelled = order.status === "CANCELLED";
            const stageIdx = PIPELINE.indexOf(order.status);
            const canCancel = CANCELLABLE.includes(order.status);

            return (
              <article
                key={order.id}
                className="rounded-3xl border border-[#252321]/8 bg-white p-5 shadow-[0_2px_12px_rgba(37,35,33,0.04)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-semibold text-[#252321]">
                        {order.restaurant?.name ?? order.restaurantId}
                      </h2>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isCancelled
                            ? "bg-[#B43D2C]/15 text-[#912D20]"
                            : order.status === "DELIVERED"
                            ? "bg-[#819B83]/25 text-[#3F5741]"
                            : "bg-[#E85D32]/12 text-[#C8461E]"
                        }`}
                      >
                        {formatOrderStatus(order.status)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#252321]/55">
                      Order <code className="font-mono text-[10px]">{order.id.slice(0, 8)}</code>{" "}
                      · Placed {formatDateTime(order.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-semibold text-[#252321]">
                      {formatInr(order.total)}
                    </p>
                    {order.delivery.etaMinutes !== null && !isCancelled && order.status !== "DELIVERED" && (
                      <p className="inline-flex items-center gap-1 text-[11px] text-[#252321]/60">
                        <Clock className="h-3 w-3 text-[#E85D32]" />
                        Est. {order.delivery.etaMinutes} min
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress stepper */}
                {!isCancelled && (
                  <div className="mt-5">
                    <div className="grid grid-cols-5 gap-1">
                      {PIPELINE.map((stage, idx) => {
                        const completed = idx <= stageIdx;
                        const current = idx === stageIdx;
                        return (
                          <div key={stage} className="flex flex-col items-center text-center">
                            <div
                              className={`flex h-6 w-6 items-center justify-center rounded-full border text-[10px] font-semibold transition-colors ${
                                completed
                                  ? "border-[#819B83] bg-[#819B83] text-white"
                                  : "border-[#252321]/15 bg-[#FFF9F2] text-[#252321]/35"
                              } ${current && stage !== "DELIVERED" ? "ring-4 ring-[#819B83]/20" : ""}`}
                            >
                              {completed ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : idx + 1}
                            </div>
                            <span
                              className={`mt-1.5 text-[9px] sm:text-[10px] leading-tight ${
                                completed
                                  ? "font-semibold text-[#252321]"
                                  : "text-[#252321]/40"
                              }`}
                            >
                              {formatOrderStatus(stage)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isCancelled && order.cancellationReason && (
                  <p className="mt-3 rounded-xl bg-[#B43D2C]/8 px-3 py-2 text-xs text-[#912D20]">
                    Cancelled: {order.cancellationReason}
                  </p>
                )}

                {/* Items snapshot */}
                <ul className="mt-4 divide-y divide-[#EFE4D6] border-t border-[#EFE4D6] pt-2 text-xs">
                  {order.items.map((item) => (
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
                        <span className="truncate text-[#252321]/85">
                          {item.quantity}× {item.dishName}{" "}
                          <span className="font-mono text-[10px] text-[#252321]/40">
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

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#252321]/6 pt-3 text-[11px] text-[#252321]/55">
                  <span>
                    {order.delivery.isEstimatedLocation
                      ? "ETA estimated from default city center"
                      : order.delivery.deliveryAddress || "Exact coordinates used"}
                  </span>
                  {canCancel && (
                    <button
                      type="button"
                      disabled={cancellingId === order.id}
                      onClick={() => handleCancel(order.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#B43D2C]/25 bg-white px-3 py-1.5 text-xs font-semibold text-[#912D20] hover:bg-[#B43D2C]/8 disabled:opacity-50 cursor-pointer"
                    >
                      {cancellingId === order.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      Cancel Order
                    </button>
                  )}
                </div>

                {/* Status history */}
                <details className="mt-2.5 text-[11px] text-[#252321]/60">
                  <summary className="cursor-pointer font-medium hover:text-[#252321]">
                    Status timeline ({order.statusHistory.length})
                  </summary>
                  <ul className="mt-2 space-y-1 pl-2 border-l border-[#252321]/10">
                    {order.statusHistory.map((h, i) => (
                      <li key={i}>
                        <strong className="text-[#252321]/80">
                          {formatOrderStatus(h.status)}
                        </strong>{" "}
                        · {formatDateTime(h.at)}
                        {h.note ? ` — ${h.note}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
