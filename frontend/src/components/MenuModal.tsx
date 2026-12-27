import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Flame,
  Loader2,
  Plus,
  Search,
  Star,
  X,
} from "lucide-react";
import type { Cart, Dish, MenuResponse, User } from "../types";
import { ApiError, addDishToCart, fetchRestaurantMenu } from "../lib/api";
import {
  formatAllergenName,
  formatDietLabel,
  formatInr,
  formatNoAllergenListed,
  formatSpiceLabel,
} from "../lib/format";
import { NEUTRAL_DISH_FALLBACK, getDishImagePath } from "../lib/imageMap";

type MenuModalProps = {
  restaurantId: string;
  user: User | null;
  onClose: () => void;
  onCartUpdated: (cart: Cart) => void;
  onRequireAuth: () => void;
};

export function MenuModal({
  restaurantId,
  user,
  onClose,
  onCartUpdated,
  onRequireAuth,
}: MenuModalProps) {
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingReplaceDish, setPendingReplaceDish] = useState<Dish | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [suitableOnly, setSuitableOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchRestaurantMenu(restaurantId, {
      q: q.trim() || undefined,
      suitableOnly: suitableOnly || undefined,
    })
      .then((data) => {
        if (!cancelled) setMenu(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Failed to load menu.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [restaurantId, q, suitableOnly]);

  const handleAdd = async (dish: Dish, replaceCart = false) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setActionError(null);
    setAddingDishId(dish.id);
    try {
      const updated = await addDishToCart({
        dishId: dish.id,
        quantity: 1,
        replaceCart,
      });
      setPendingReplaceDish(null);
      onCartUpdated(updated);
    } catch (err) {
      if (err instanceof ApiError && err.code === "DIFFERENT_RESTAURANT") {
        setPendingReplaceDish(dish);
      } else {
        setActionError(err instanceof ApiError ? err.message : "Could not add dish.");
      }
    } finally {
      setAddingDishId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252321]/45 p-3 sm:p-5 backdrop-blur-xs">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#252321]/10 bg-[#FFF9F2] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#252321]/8 bg-white px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#252321]">
                {menu?.restaurant.name ?? restaurantId}
              </h2>
              {menu && (
                <>
                  <span className="rounded-full bg-[#FFF9F2] border border-[#252321]/10 px-2 py-0.5 font-mono text-[10px]">
                    {menu.restaurant.id}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      menu.restaurant.isOpen
                        ? "bg-[#819B83]/20 text-[#49634B]"
                        : "bg-[#B43D2C]/15 text-[#912D20]"
                    }`}
                  >
                    {menu.restaurant.isOpen ? "Open" : "Closed"}
                  </span>
                </>
              )}
            </div>
            {menu && (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#252321]/65">
                <span>{menu.restaurant.summary}</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-[#252321]">
                  <Star className="h-3 w-3 fill-[#E85D32] text-[#E85D32]" />
                  {menu.restaurant.rating.toFixed(1)}
                </span>
                <span>{menu.restaurant.openHours}</span>
                {menu.delivery.travelMinutes !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#E85D32]" />
                    ~{menu.delivery.travelMinutes} min travel
                    {menu.delivery.isEstimatedLocation ? " (est. city center)" : ""}
                  </span>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-full p-1.5 text-[#252321]/50 hover:bg-[#252321]/5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#252321]/8 bg-white/80 px-5 py-2.5">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#252321]/40" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search dishes…"
              className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-[#E85D32]"
            />
          </div>
          {user && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#252321]/12 bg-white px-3 py-1.5 text-xs font-medium text-[#252321]/75">
              <input
                type="checkbox"
                checked={suitableOnly}
                onChange={(e) => setSuitableOnly(e.target.checked)}
                className="accent-[#819B83]"
              />
              Only suitable for my profile
            </label>
          )}
        </div>

        {/* Alerts */}
        {actionError && (
          <div className="mx-5 mt-3 flex items-start justify-between gap-2 rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 px-3 py-2 text-xs text-[#912D20]">
            <span className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {actionError}
            </span>
            <button type="button" onClick={() => setActionError(null)} className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {pendingReplaceDish && (
          <div className="mx-5 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E85D32]/35 bg-[#FFF4EC] px-3.5 py-2.5 text-xs text-[#7B3516]">
            <span>
              Your cart has items from another restaurant. Replace cart with{" "}
              <strong>{pendingReplaceDish.name}</strong>?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleAdd(pendingReplaceDish, true)}
                className="rounded-lg bg-[#E85D32] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
              >
                Replace Cart
              </button>
              <button
                type="button"
                onClick={() => setPendingReplaceDish(null)}
                className="rounded-lg border border-[#252321]/15 bg-white px-2.5 py-1 text-[11px] cursor-pointer"
              >
                Keep Current
              </button>
            </div>
          </div>
        )}

        {menu && !menu.restaurant.isOpen && (
          <div className="mx-5 mt-3 rounded-xl border border-[#252321]/15 bg-[#252321]/[0.04] px-3.5 py-2 text-xs text-[#252321]/75">
            This restaurant is currently closed and cannot accept new orders.
          </div>
        )}

        {/* Dish list */}
        <div className="flex-1 overflow-y-auto scrollbar-thin p-5">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#252321]/60">
              <Loader2 className="h-4 w-4 animate-spin text-[#E85D32]" />
              Loading menu…
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-[#B43D2C]/20 bg-white p-6 text-center text-sm text-[#912D20]">
              {error}
            </div>
          ) : !menu || menu.dishes.length === 0 ? (
            <div className="rounded-2xl border border-[#252321]/8 bg-white p-8 text-center text-sm text-[#252321]/60">
              No dishes match the current filters.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {menu.dishes.map((dish) => {
                const blocked = user && !dish.dietaryCheck.compatible;
                const closed = !menu.restaurant.isOpen;
                const peanutSafeNote =
                  user?.allergens.some((a) => a.toLowerCase().includes("peanut")) &&
                  !dish.allergens.includes("peanut");

                return (
                  <div
                    key={dish.id}
                    className={`flex flex-col overflow-hidden rounded-2xl border bg-white transition ${
                      blocked
                        ? "border-[#B43D2C]/20 opacity-85"
                        : "border-[#EFE4D6] hover:border-[#E85D32]/35"
                    }`}
                  >
                    <div className="flex gap-3 p-3.5">
                      <div className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-[#EFE4D6] bg-[#FBF1E4]">
                        <img
                          src={getDishImagePath(dish.name, dish.vegType)}
                          alt={dish.name}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = NEUTRAL_DISH_FALLBACK;
                          }}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 flex flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm font-semibold text-[#252321]">
                                {dish.name}
                              </h3>
                              <span className="font-mono text-[10px] text-[#252321]/40">
                                {dish.id}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span
                                className={`rounded-full px-2 py-0.5 font-semibold ${
                                  dish.vegType === "veg"
                                    ? "bg-[#819B83]/20 text-[#49634B]"
                                    : dish.vegType === "egg"
                                    ? "bg-[#E9B949]/25 text-[#7A590C]"
                                    : "bg-[#B43D2C]/15 text-[#912D20]"
                                }`}
                              >
                                {formatDietLabel(dish.vegType)}
                              </span>
                              {dish.jainFriendly && (
                                <span className="rounded-full bg-[#819B83]/20 px-2 py-0.5 font-semibold text-[#49634B]">
                                  Jain
                                </span>
                              )}
                              <span className="inline-flex items-center gap-0.5 text-[#252321]/65">
                                <Flame className="h-3 w-3 text-[#E85D32]" />
                                {formatSpiceLabel(dish.spiceLevel)} ({dish.spiceLevel}/5)
                              </span>
                            </div>
                          </div>
                          <span className="shrink-0 text-sm font-semibold text-[#252321]">
                            {formatInr(dish.price)}
                          </span>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#252321]/60">
                          <span className="inline-flex items-center gap-0.5">
                            <Star className="h-3 w-3 fill-[#E85D32] text-[#E85D32]" />
                            {dish.rating.toFixed(1)}
                          </span>
                          <span>
                            Prep {dish.prepMinutes}m
                            {dish.etaMinutes !== null ? ` · ETA ${dish.etaMinutes}m` : ""}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col px-3.5 pb-3.5">
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        {dish.allergens.length > 0 ? (
                          <span className="rounded-md bg-[#FFF4EC] border border-[#E85D32]/20 px-1.5 py-0.5 text-[#8A3B1B]">
                            Allergens: {dish.allergens.map(formatAllergenName).join(", ")}
                          </span>
                        ) : (
                          <span className="rounded-md bg-[#819B83]/12 px-1.5 py-0.5 text-[#49634B]">
                            No listed allergens
                          </span>
                        )}
                        {peanutSafeNote && dish.allergens.length > 0 && (
                          <span className="rounded-md bg-[#819B83]/12 px-1.5 py-0.5 text-[#49634B]">
                            {formatNoAllergenListed("peanut")}
                          </span>
                        )}
                      </div>

                      {blocked && (
                        <p className="mt-2 text-[11px] font-medium text-[#912D20]">
                          {dish.dietaryCheck.reasons.join(" · ")}
                        </p>
                      )}

                      <div className="mt-auto pt-3 flex justify-end">
                        <button
                          type="button"
                          disabled={addingDishId === dish.id || closed || Boolean(blocked)}
                          onClick={() => handleAdd(dish)}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#E85D32] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#D44F26] disabled:cursor-not-allowed disabled:bg-[#252321]/15 disabled:text-[#252321]/45 cursor-pointer"
                        >
                          {addingDishId === dish.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          {closed ? "Closed" : blocked ? "Not suitable" : "Add"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
