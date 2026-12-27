import { useState } from "react";
import { Clock, MapPin, Star } from "lucide-react";
import type { RestaurantSummary } from "../types";
import { formatInr, formatPriceBand } from "../lib/format";
import {
  NEUTRAL_DISH_FALLBACK,
  getRestaurantCoverImage,
} from "../lib/imageMap";

type RestaurantCardProps = {
  restaurant: RestaurantSummary;
  onSelectMenu: (restaurantId: string) => void;
  compact?: boolean;
  userDiet?: string | null;
};

export function RestaurantCard({
  restaurant,
  onSelectMenu,
  compact = false,
  userDiet = null,
}: RestaurantCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const cover = getRestaurantCoverImage(restaurant.id, userDiet);

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-[#EFE4D6] bg-white shadow-warm-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-warm-md">
      <div
        className={`relative w-full overflow-hidden bg-[#FBF1E4] ${
          compact ? "aspect-[16/9]" : "aspect-[4/3]"
        }`}
      >
        {!imgFailed ? (
          <img
            src={cover.src}
            alt={cover.dishLabel || `${restaurant.cuisine} dish`}
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
        ) : (
          <img
            src={NEUTRAL_DISH_FALLBACK}
            alt=""
            className="h-full w-full object-cover"
          />
        )}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold backdrop-blur-sm ${
              restaurant.isOpen
                ? "bg-[#819B83]/95 text-white"
                : "bg-[#252321]/80 text-white/90"
            }`}
          >
            {restaurant.isOpen ? "Open" : "Closed"}
          </span>
          <span className="rounded-full bg-white/90 px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#252321]/80">
            {restaurant.id}
          </span>
        </div>
        <div className="absolute right-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#252321] shadow-xs">
          <Star className="h-3 w-3 fill-[#E85D32] text-[#E85D32]" />
          {restaurant.rating.toFixed(1)}
        </div>
      </div>

      <div className={`flex flex-1 flex-col ${compact ? "p-3" : "p-3.5"}`}>
        <div className="flex items-start justify-between gap-2">
          <h3
            className={`font-display font-semibold leading-snug text-[#252321] ${
              compact ? "text-[14px]" : "text-[16px]"
            }`}
          >
            {restaurant.name}
          </h3>
          <span className="shrink-0 text-[11px] font-semibold text-[#6B6259]">
            {formatPriceBand(restaurant.priceBand)}
          </span>
        </div>

        <p className="mt-0.5 text-[11px] text-[#6B6259]">
          {restaurant.cuisine} · {restaurant.city}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#6B6259]">
          {restaurant.delivery.etaMinutes !== null && (
            <span className="inline-flex items-center gap-1 font-medium text-[#252321]/80">
              <Clock className="h-3 w-3 text-[#E85D32]" />
              {restaurant.delivery.etaMinutes}m
              {restaurant.delivery.isEstimatedLocation ? " est." : ""}
            </span>
          )}
          {restaurant.minDishPrice !== null && (
            <span>From {formatInr(restaurant.minDishPrice)}</span>
          )}
          {!compact && restaurant.delivery.distanceKm !== null && (
            <span className="inline-flex items-center gap-0.5 text-[#6B6259]/80">
              <MapPin className="h-3 w-3" />
              {restaurant.delivery.distanceKm} km
            </span>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#EFE4D6] pt-2.5 mt-2.5">
          <span className="text-[11px] text-[#6B6259]">
            {restaurant.matchingDishCount} dish
            {restaurant.matchingDishCount === 1 ? "" : "es"}
          </span>
          <button
            type="button"
            onClick={() => onSelectMenu(restaurant.id)}
            className="rounded-lg border border-[#E85D32]/25 bg-[#FDECE3]/60 px-2.5 py-1 text-[11px] font-semibold text-[#E85D32] transition hover:bg-[#E85D32] hover:text-white cursor-pointer"
          >
            View Menu
          </button>
        </div>
      </div>
    </article>
  );
}
