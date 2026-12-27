import { useEffect, useState } from "react";
import { Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import type { DietType, RestaurantSearchResponse, User } from "../types";
import { ApiError, searchRestaurants } from "../lib/api";
import {
  DATASET_ALLERGENS,
  DATASET_CUISINES,
  SUPPORTED_CITIES,
  SUPPORTED_DIETS,
  formatAllergenName,
} from "../lib/format";
import { RestaurantCard } from "./RestaurantCard";

type RestaurantsViewProps = {
  user: User | null;
  defaultCity: string;
  onSelectMenu: (restaurantId: string) => void;
};

export function RestaurantsView({
  user,
  defaultCity,
  onSelectMenu,
}: RestaurantsViewProps) {
  const [city, setCity] = useState(user?.city ?? defaultCity);
  const [cuisine, setCuisine] = useState("");
  const [q, setQ] = useState("");
  const [minRating, setMinRating] = useState("");
  const [priceBand, setPriceBand] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [diet, setDiet] = useState<DietType | "">(user?.diet ?? "");
  const [excludeAllergens, setExcludeAllergens] = useState<string[]>(
    user?.allergens ?? []
  );
  const [maxSpice, setMaxSpice] = useState("");
  const [maxEta, setMaxEta] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [sort, setSort] = useState<"rating" | "eta" | "price">("rating");
  const [showFilters, setShowFilters] = useState(false);

  const [data, setData] = useState<RestaurantSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      searchRestaurants({
        city: city || undefined,
        cuisine: cuisine || undefined,
        q: q.trim() || undefined,
        minRating: minRating ? Number(minRating) : undefined,
        priceBand: priceBand ? Number(priceBand) : undefined,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        diet: diet || undefined,
        excludeAllergens: excludeAllergens.length > 0 ? excludeAllergens : undefined,
        maxSpice: maxSpice ? Number(maxSpice) : undefined,
        maxEta: maxEta ? Number(maxEta) : undefined,
        openOnly,
        sort,
        limit: 40,
      })
        .then((res) => {
          if (!cancelled) setData(res);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(
              err instanceof ApiError ? err.message : "Failed to load restaurants."
            );
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    city,
    cuisine,
    q,
    minRating,
    priceBand,
    maxPrice,
    diet,
    excludeAllergens,
    maxSpice,
    maxEta,
    openOnly,
    sort,
  ]);

  const toggleAllergen = (a: string) => {
    setExcludeAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const resetFilters = () => {
    setCuisine("");
    setQ("");
    setMinRating("");
    setPriceBand("");
    setMaxPrice("");
    setDiet(user?.diet ?? "");
    setExcludeAllergens(user?.allergens ?? []);
    setMaxSpice("");
    setMaxEta("");
    setOpenOnly(false);
    setSort("rating");
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 pb-28 lg:pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#252321]">
            Explore Restaurants
          </h1>
          <p className="mt-1 text-xs text-[#6B6259]">
            Food images are for representation purposes only.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#252321]/12 bg-white px-3.5 py-2 text-xs font-semibold text-[#252321]/80 hover:border-[#E85D32]/40 cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#E85D32]" />
          {showFilters ? "Hide Filters" : "Filters"}
        </button>
      </div>

      {/* Primary search bar */}
      <div className="mt-4 flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#252321]/40" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search restaurant, cuisine, or dish…"
            className="w-full rounded-2xl border border-[#252321]/12 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#E85D32] focus:ring-2 focus:ring-[#E85D32]/15"
          />
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-2xl border border-[#252321]/12 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85D32]"
        >
          {SUPPORTED_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as "rating" | "eta" | "price")}
          className="rounded-2xl border border-[#252321]/12 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#E85D32]"
        >
          <option value="rating">Sort: Rating</option>
          <option value="eta">Sort: Fastest ETA</option>
          <option value="price">Sort: Lowest Price</option>
        </select>
      </div>

      {/* Expanded filters */}
      {showFilters && (
        <div className="mt-3 rounded-2xl border border-[#252321]/10 bg-white p-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Cuisine
              </label>
              <select
                value={cuisine}
                onChange={(e) => setCuisine(e.target.value)}
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              >
                <option value="">All cuisines</option>
                {DATASET_CUISINES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Diet
              </label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value as DietType | "")}
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              >
                <option value="">Any diet</option>
                {SUPPORTED_DIETS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Min rating
              </label>
              <select
                value={minRating}
                onChange={(e) => setMinRating(e.target.value)}
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              >
                <option value="">Any</option>
                <option value="3.5">3.5+</option>
                <option value="4">4.0+</option>
                <option value="4.5">4.5+</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Price band
              </label>
              <select
                value={priceBand}
                onChange={(e) => setPriceBand(e.target.value)}
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              >
                <option value="">Any</option>
                <option value="1">₹ (Budget)</option>
                <option value="2">₹₹ (Moderate)</option>
                <option value="3">₹₹₹ (Upscale)</option>
                <option value="4">₹₹₹₹ (Premium)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Max dish price (₹)
              </label>
              <input
                type="number"
                min={1}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="e.g. 350"
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Max spice (0–5)
              </label>
              <select
                value={maxSpice}
                onChange={(e) => setMaxSpice(e.target.value)}
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              >
                <option value="">Any</option>
                {[0, 1, 2, 3, 4, 5].map((s) => (
                  <option key={s} value={s}>
                    Up to {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#252321]/65">
                Max ETA (min)
              </label>
              <input
                type="number"
                min={1}
                value={maxEta}
                onChange={(e) => setMaxEta(e.target.value)}
                placeholder="e.g. 35"
                className="w-full rounded-xl border border-[#252321]/12 bg-[#FFF9F2]/40 px-2.5 py-1.5 text-xs"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 self-end pb-1.5 text-xs font-medium text-[#252321]/80">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="accent-[#819B83]"
              />
              Open now only
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#252321]/8">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#252321]/60 mr-1">
                Exclude allergens:
              </span>
              {DATASET_ALLERGENS.map((a) => {
                const active = excludeAllergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] capitalize transition cursor-pointer ${
                      active
                        ? "border-[#252321] bg-[#252321] text-white"
                        : "border-[#252321]/15 bg-[#FFF9F2]/60 text-[#252321]/70"
                    }`}
                  >
                    {formatAllergenName(a)}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#E85D32] hover:underline cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </div>
      )}

      {data?.deliveryLocation.isEstimated && data.deliveryLocation.note && (
        <p className="mt-3 text-[11px] text-[#252321]/55">
          {data.deliveryLocation.note}
        </p>
      )}

      <div className="mt-4">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[#252321]/60">
            <Loader2 className="h-4 w-4 animate-spin text-[#E85D32]" />
            Finding restaurants…
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-[#B43D2C]/25 bg-white p-6 text-center text-sm text-[#912D20]">
            {error}
          </div>
        ) : !data || data.restaurants.length === 0 ? (
          <div className="rounded-2xl border border-[#252321]/8 bg-white p-10 text-center">
            <p className="font-display text-lg font-semibold text-[#252321]">
              No matching restaurants
            </p>
            <p className="mt-1 text-xs text-[#252321]/60">
              Try loosening your price, ETA, or spice filters.
            </p>
          </div>
        ) : (
          <>
            <p className="mb-3 text-xs text-[#252321]/60">
              Showing <strong>{data.restaurants.length}</strong> of{" "}
              <strong>{data.total}</strong> restaurants in {city}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.restaurants.map((r) => (
                <RestaurantCard
                  key={r.id}
                  restaurant={r}
                  userDiet={user?.diet ?? null}
                  onSelectMenu={onSelectMenu}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
