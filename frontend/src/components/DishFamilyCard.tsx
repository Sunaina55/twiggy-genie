import { useState } from "react";
import { ChevronDown, ChevronUp, Clock, Flame, Loader2, Plus, Star } from "lucide-react";
import type { Cart, Dish, DishFamilyGroup, DishFamilyOption } from "../types";
import {
  formatAllergenName,
  formatInr,
  formatNoAllergenListed,
  formatSpiceLabel,
  getDishImage,
} from "../lib/format";
import { NEUTRAL_DISH_FALLBACK } from "../lib/imageMap";

type DishFamilyCardProps = {
  family: DishFamilyGroup;
  singleFamilyOnly?: boolean;
  hideCuisine?: boolean;
  restrictedAllergens: string[];
  cart: Cart | null;
  busyDishId: string | null;
  disabled?: boolean;
  onAddDish: (dish: Dish) => void;
};

function toDishPayload(opt: DishFamilyOption): Dish {
  return {
    id: opt.id,
    restaurantId: opt.restaurantId,
    restaurantName: opt.restaurantName,
    cuisine: opt.cuisine,
    name: opt.name,
    vegType: opt.vegType,
    jainFriendly: opt.jainFriendly,
    spiceLevel: opt.spiceLevel,
    allergens: opt.allergens,
    price: opt.price,
    prepMinutes: opt.prepMinutes,
    rating: opt.rating,
    etaMinutes: opt.etaMinutes,
    travelMinutes: null,
    distanceKm: null,
    dietaryCheck: opt.dietaryCheck,
  };
}

export function DishFamilyCard({
  family,
  singleFamilyOnly = false,
  hideCuisine = false,
  restrictedAllergens,
  cart,
  busyDishId,
  disabled = false,
  onAddDish,
}: DishFamilyCardProps) {
  const [expanded, setExpanded] = useState(false);

  const defaultVisibleCount = singleFamilyOnly ? Math.min(3, family.options.length) : 1;
  const visibleOptions = expanded
    ? family.options
    : family.options.slice(0, defaultVisibleCount);
  const hiddenCount = Math.max(0, family.options.length - defaultVisibleCount);
  const extraBeyondLoaded = Math.max(0, family.totalOptions - family.options.length);

  const priceLabel =
    family.minPrice === family.maxPrice
      ? formatInr(family.minPrice)
      : `${formatInr(family.minPrice)} – ${formatInr(family.maxPrice)}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#EFE4D6] bg-[#FFFDF9] text-xs transition hover:border-[#E85D32]/30 hover:shadow-warm-sm">
      {/* Compact single dish-family header with ONE photograph */}
      <div className="flex gap-3 p-3">
        <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-[#FBF1E4]">
          <img
            src={getDishImage(family.familyName, family.vegType)}
            alt={family.familyName}
            onError={(e) => {
              e.currentTarget.src = NEUTRAL_DISH_FALLBACK;
            }}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[14px] font-semibold text-[#252321]">
                {family.familyName}
              </p>
              <p className="mt-0.5 text-[11px] text-[#6B6259]">
                {!hideCuisine ? `${family.cuisine} · ` : ""}
                {priceLabel}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[#FDECE3] px-2 py-0.5 text-[10px] font-semibold text-[#C8461E]">
              {family.totalOptions} {family.totalOptions === 1 ? "option" : "options"}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-[#6B6259]">
            {family.jainFriendly && (
              <span className="rounded-full bg-[#819B83]/18 px-2 py-0.5 font-medium text-[#3F5741]">
                Jain
              </span>
            )}
            {family.spiceLevel >= 3 && (
              <span className="inline-flex items-center gap-0.5 text-[#C8461E]">
                <Flame className="h-2.5 w-2.5" />
                {formatSpiceLabel(family.spiceLevel)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Actual restaurant & variant options with individual Add to Cart buttons */}
      <div className="divide-y divide-[#EFE4D6]/80 border-t border-[#EFE4D6]/80 bg-white">
        {visibleOptions.map((opt) => {
          const inCartQty =
            cart?.items.find((it) => it.dishId === opt.id)?.quantity ?? 0;
          const isBusy = busyDishId === opt.id;
          const notListedNotes = restrictedAllergens
            .filter((a) => !opt.allergens.includes(a))
            .slice(0, 2)
            .map((a) => formatNoAllergenListed(a));

          return (
            <div
              key={opt.id}
              className="flex items-center justify-between gap-2.5 px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate font-semibold text-[#252321]">
                    {opt.restaurantName}
                  </span>
                  {opt.variant && (
                    <span className="rounded-md bg-[#FFF4EC] px-1.5 py-0.5 text-[10px] font-medium text-[#8A3B1B]">
                      {opt.variant}
                    </span>
                  )}
                </div>

                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-[#6B6259]">
                  <span className="font-semibold text-[#252321]">
                    {formatInr(opt.price)}
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Star className="h-2.5 w-2.5 fill-[#E85D32] text-[#E85D32]" />
                    {opt.rating.toFixed(1)}
                  </span>
                  {opt.etaMinutes != null && (
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="h-2.5 w-2.5 text-[#819B83]" />
                      {opt.etaMinutes} min
                    </span>
                  )}
                  {opt.allergens.length > 0 ? (
                    <span className="font-medium text-[#8A3B1B]">
                      Contains: {opt.allergens.map(formatAllergenName).join(", ")}
                    </span>
                  ) : notListedNotes.length > 0 ? (
                    <span className="text-[#49634B]">
                      {notListedNotes.join(" · ")}
                    </span>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                disabled={isBusy || disabled}
                onClick={() => onAddDish(toDishPayload(opt))}
                className={`shrink-0 inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer disabled:opacity-60 ${
                  inCartQty > 0
                    ? "border border-[#819B83] bg-[#819B83]/15 text-[#3F5741] hover:bg-[#819B83]/25"
                    : "bg-[#E85D32] text-white hover:bg-[#D14D24]"
                }`}
              >
                {isBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Plus className="h-3 w-3" />
                )}
                {inCartQty > 0 ? `Added (${inCartQty})` : "Add"}
              </button>
            </div>
          );
        })}
      </div>

      {/* Expandable remaining options */}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex w-full items-center justify-center gap-1 border-t border-[#EFE4D6]/80 bg-[#FFF9F2] py-2 text-[11px] font-semibold text-[#C8461E] transition hover:bg-[#FDECE3]/70 cursor-pointer"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Show fewer options
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Show {hiddenCount} more {hiddenCount === 1 ? "option" : "options"}
              {extraBeyondLoaded > 0 ? ` (of ${family.totalOptions} total)` : ""}
            </>
          )}
        </button>
      )}
    </div>
  );
}
