import {
  BASE_DISH_IMAGES,
  NEUTRAL_DISH_FALLBACK,
  RESTAURANT_COVER_IMAGES,
} from "./foodImageData";

export { NEUTRAL_DISH_FALLBACK };

export const HERO_DOSA_IMAGE = "/images/hero/hero-dosa.webp";
export const HERO_SPREAD_IMAGE = "/images/hero/hero-spread.webp";

/**
 * Strips variant suffixes such as "(Regular)", "(Special)", "(Combo)"
 * so dish variants map deterministically to the same authentic base image.
 */
export function normalizeDishBaseName(name: string): string {
  return name
    .replace(/\s*\((?:Regular|Special|Combo|Large|Small|Half|Full|Mini)\)\s*$/i, "")
    .trim()
    .toLowerCase();
}

/**
 * Returns the exact matching local WebP dish photograph.
 * Strictly guards veg dishes against nonveg/egg photography, and returns
 * a neutral fallback instead of an unrelated dish when no exact match exists.
 */
export function getDishImagePath(
  dishName: string,
  vegType?: string | null
): string {
  const key = normalizeDishBaseName(dishName);
  const entry = BASE_DISH_IMAGES[key];

  if (!entry) {
    return NEUTRAL_DISH_FALLBACK;
  }

  // Strict diet safety check: never show nonveg/egg photography for a veg dish
  const requestedDiet = vegType?.toLowerCase() ?? "";
  if (
    (requestedDiet === "veg" || requestedDiet === "jain") &&
    entry.vegType !== "veg"
  ) {
    return NEUTRAL_DISH_FALLBACK;
  }

  if (requestedDiet === "eggetarian" && entry.vegType === "nonveg") {
    return NEUTRAL_DISH_FALLBACK;
  }

  return entry.src;
}

/**
 * Returns a restaurant's unique cover photograph selected from dishes actually
 * present on that restaurant's menu (precomputed in foodImageData.ts to avoid
 * duplicate covers across restaurants displayed together).
 */
export function getRestaurantCoverImage(
  restaurantId: string,
  userDiet?: string | null
): { src: string; dishLabel: string } {
  const entry = RESTAURANT_COVER_IMAGES[restaurantId.trim().toUpperCase()];
  if (!entry) {
    return { src: NEUTRAL_DISH_FALLBACK, dishLabel: "" };
  }

  const vegContext =
    userDiet === "veg" || userDiet === "jain" || userDiet === "eggetarian";
  if (vegContext) {
    return {
      src: entry.vegSrc || NEUTRAL_DISH_FALLBACK,
      dishLabel: entry.vegDish,
    };
  }

  return {
    src: entry.src || NEUTRAL_DISH_FALLBACK,
    dishLabel: entry.dish,
  };
}

/**
 * Used only for the cuisine quick-pick chips on the homepage.
 */
export function getCuisineChipImage(cuisine: string): string {
  const key = cuisine.trim().toLowerCase();
  if (key.includes("south")) return "/images/dishes/masala-dosa.webp";
  if (key.includes("biryani")) return "/images/dishes/veg-dum-biryani.webp";
  if (key.includes("north")) return "/images/dishes/dal-makhani.webp";
  if (key.includes("chinese")) return "/images/dishes/veg-hakka-noodles.webp";
  if (key.includes("street")) return "/images/dishes/pani-puri.webp";
  if (key.includes("healthy")) return "/images/dishes/quinoa-salad.webp";
  if (key.includes("dessert")) return "/images/dishes/gulab-jamun.webp";
  if (key.includes("seafood")) return "/images/dishes/prawn-curry.webp";
  return NEUTRAL_DISH_FALLBACK;
}
