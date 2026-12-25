export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

const ALLERGEN_ALIASES: Readonly<Record<string, string>> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  egg: "egg",
  eggs: "egg",
  dairy: "dairy",
  milk: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  shellfish: "shellfish",
  "shell fish": "shellfish",
  shrimp: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  tree_nut: "tree_nut",
  "tree nut": "tree_nut",
  "tree-nut": "tree_nut",
  "tree nuts": "tree_nut",
  "tree-nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  nuts: "tree_nut",
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return ALLERGEN_ALIASES[cleaned] ?? cleaned;
}

export function normalizeAllergenList(items: string[]): string[] {
  return [...new Set(items.map(normalizeAllergen).filter(Boolean))];
}

export function isDishAllowedForDiet(
  dish: { vegType: string; jainFriendly: boolean },
  diet: DietType
): boolean {
  const vegType = dish.vegType.toLowerCase();
  switch (diet) {
    case "jain":
      return vegType === "veg" && dish.jainFriendly === true;
    case "veg":
      return vegType === "veg";
    case "eggetarian":
      return vegType === "veg" || vegType === "egg";
    case "nonveg":
      return true;
  }
}

export type DietaryCheckResult = {
  compatible: boolean;
  dietViolation: boolean;
  matchedAllergens: string[];
  reasons: string[];
};

export function checkDishSuitability(
  dish: { vegType: string; jainFriendly: boolean; allergens: string[] },
  preferences: { diet?: DietType; allergens?: string[] }
): DietaryCheckResult {
  const reasons: string[] = [];
  let dietViolation = false;

  if (
    preferences.diet &&
    !isDishAllowedForDiet(dish, preferences.diet)
  ) {
    dietViolation = true;
    if (preferences.diet === "jain") {
      reasons.push("Dish is not Jain-friendly");
    } else if (preferences.diet === "veg") {
      reasons.push(`Dish is ${dish.vegType}, not vegetarian`);
    } else if (preferences.diet === "eggetarian") {
      reasons.push(`Dish is ${dish.vegType}, not suitable for eggetarian diet`);
    }
  }

  const restrictedAllergens = new Set(
    normalizeAllergenList(preferences.allergens ?? [])
  );
  const dishAllergens = normalizeAllergenList(dish.allergens ?? []);
  const matchedAllergens = dishAllergens.filter((allergen) =>
    restrictedAllergens.has(allergen)
  );

  if (matchedAllergens.length > 0) {
    reasons.push(`Contains allergen(s): ${matchedAllergens.join(", ")}`);
  }

  return {
    compatible: !dietViolation && matchedAllergens.length === 0,
    dietViolation,
    matchedAllergens,
    reasons,
  };
}
