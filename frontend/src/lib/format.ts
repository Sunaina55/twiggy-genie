import type { DietType, OrderStatus } from "../types";
import { getCuisineChipImage, getDishImagePath } from "./imageMap";

export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export const SUPPORTED_DIETS: Array<{ value: DietType; label: string }> = [
  { value: "veg", label: "Veg" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Veg" },
];

export const DATASET_ALLERGENS = [
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
] as const;

export const DATASET_CUISINES = [
  "Biryani",
  "Chinese",
  "Desserts",
  "Healthy",
  "North Indian",
  "Seafood",
  "South Indian",
  "Street Food",
] as const;

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatPriceBand(band: number): string {
  return "₹".repeat(Math.max(1, Math.min(4, band)));
}

export function formatDietLabel(diet: string): string {
  switch (diet.toLowerCase()) {
    case "veg":
      return "Veg";
    case "jain":
      return "Jain";
    case "egg":
    case "eggetarian":
      return "Egg";
    case "nonveg":
      return "Non-Veg";
    default:
      return diet;
  }
}

export function formatSpiceLabel(level: number): string {
  if (level <= 0) return "No spice";
  if (level === 1) return "Mild";
  if (level === 2) return "Light-Med";
  if (level === 3) return "Medium";
  if (level === 4) return "Spicy";
  return "Fiery";
}

export function formatAllergenName(allergen: string): string {
  return allergen.replace(/_/g, " ");
}

/**
 * Intentionally avoids guaranteed "-free" claims (e.g. "Peanut-free").
 * Always reports what is listed or not listed in dataset metadata.
 */
export function formatNoAllergenListed(allergen: string): string {
  const normalized = allergen.trim().toLowerCase();
  if (normalized === "peanut" || normalized === "peanuts") {
    return "No peanuts listed";
  }
  if (normalized === "tree_nut" || normalized === "tree nuts") {
    return "No tree nuts listed";
  }
  if (normalized === "egg" || normalized === "eggs") {
    return "No eggs listed";
  }
  return `No ${formatAllergenName(normalized)} listed`;
}

export function formatOrderStatus(status: OrderStatus): string {
  switch (status) {
    case "PLACED":
      return "Placed";
    case "ACCEPTED":
      return "Accepted";
    case "PREPARING":
      return "Preparing";
    case "OUT_FOR_DELIVERY":
      return "Out for delivery";
    case "DELIVERED":
      return "Delivered";
    case "CANCELLED":
      return "Cancelled";
  }
}

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function formatToolAction(toolName: string, input: unknown): string {
  const args = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  switch (toolName) {
    case "search_restaurants": {
      const parts: string[] = [];
      if (typeof args.cuisine === "string") parts.push(args.cuisine);
      if (typeof args.city === "string") parts.push(`in ${args.city}`);
      if (typeof args.maxPrice === "number") parts.push(`under ${formatInr(args.maxPrice)}`);
      return parts.length > 0
        ? `Searched restaurants (${parts.join(", ")})`
        : "Searched restaurants for your profile";
    }
    case "get_menu":
      return typeof args.restaurantId === "string"
        ? `Fetched menu for ${args.restaurantId}`
        : "Fetched restaurant menu";
    case "add_to_cart": {
      const action = typeof args.action === "string" ? args.action : "add";
      if (action === "remove") {
        return `Removed ${String(args.dishId ?? "item")} from cart`;
      }
      if (action === "replace") {
        return "Replaced items in your cart";
      }
      if (action === "set") {
        return `Updated ${String(args.dishId ?? "item")} quantity to ${String(args.quantity ?? "")}`;
      }
      return `Added ${String(args.quantity ?? 1)}× ${String(args.dishId ?? "dish")} to cart`;
    }
    case "view_cart":
      return "Checked your live cart";
    case "preview_order":
      return typeof args.maxTotal === "number"
        ? `Prepared order preview (cap ${formatInr(args.maxTotal)})`
        : "Prepared order preview for approval";
    case "place_order":
      return "Placed your confirmed order";
    case "track_order":
      return typeof args.orderId === "string"
        ? `Checked live order status`
        : "Retrieved your order history";
    case "cancel_order":
      return "Cancelled the order";
    default:
      return `Called ${toolName}`;
  }
}

export function getCuisineImage(
  cuisine?: string | null,
  _dietContext?: string | null
): string {
  return getCuisineChipImage(cuisine ?? "");
}

export function getDishImage(
  dishName: string,
  vegType?: string | null,
  _cuisine?: string | null
): string {
  return getDishImagePath(dishName, vegType);
}

export function hasMissingExpiry(expiresAt: string): boolean {
  const ts = Date.parse(expiresAt);
  return Number.isNaN(ts) || ts <= Date.now();
}
