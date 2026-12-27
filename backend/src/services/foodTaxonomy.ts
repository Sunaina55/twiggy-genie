/**
 * General-purpose food taxonomy, synonyms, and deterministic dish relevance
 * scoring. Categories map to dish-name concepts across multiple cuisines
 * rather than locking onto a single restaurant cuisine.
 */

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

export const DATASET_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export type CategoryDefinition = {
  id: string;
  triggers: string[];
  dishTokens: string[];
  cuisineHints?: string[];
  /** True when the dataset contains no items for this category (e.g. drinks). */
  knownEmpty?: boolean;
};

export const FOOD_CATEGORIES: readonly CategoryDefinition[] = [
  {
    id: "rice",
    triggers: ["rice", "chawal", "bhat", "rice dish", "rice dishes", "pulao", "pulav"],
    // Spans South Indian, Chinese, Biryani, Healthy, and North Indian cuisines!
    dishTokens: ["rice", "biryani", "khichdi", "pulao"],
  },
  {
    id: "biryani",
    triggers: ["biryani", "biriyani", "briyani", "dum biryani"],
    dishTokens: ["biryani"],
    cuisineHints: ["Biryani"],
  },
  {
    id: "pizza",
    triggers: ["pizza", "pizzas", "margherita", "pepperoni"],
    dishTokens: ["pizza"],
  },
  {
    id: "dosa",
    triggers: ["dosa", "dosai", "masala dosa", "mysore dosa"],
    dishTokens: ["dosa"],
    cuisineHints: ["South Indian"],
  },
  {
    id: "paneer",
    triggers: ["paneer", "cottage cheese"],
    dishTokens: ["paneer"],
  },
  {
    id: "noodles",
    triggers: ["noodle", "noodles", "chowmein", "chow mein", "hakka"],
    dishTokens: ["noodles", "hakka"],
    cuisineHints: ["Chinese"],
  },
  {
    id: "curry",
    triggers: ["curry", "gravy", "sabzi", "sabji", "masala"],
    dishTokens: ["curry", "masala", "makhani", "rogan josh", "manchurian"],
  },
  {
    id: "bread",
    triggers: ["paratha", "roti", "bread", "bhature", "bhatura", "pav"],
    dishTokens: ["paratha", "bhature", "pav", "dabeli", "roll"],
  },
  {
    id: "breakfast",
    triggers: ["breakfast", "nashta", "tiffin", "morning meal"],
    dishTokens: ["dosa", "idli", "vada", "upma", "paratha"],
  },
  {
    id: "light",
    triggers: ["light", "healthy", "diet meal", "low calorie", "salad", "bowl", "halka"],
    dishTokens: ["salad", "quinoa", "sprouts", "khichdi", "idli", "upma", "fruit custard", "grilled chicken bowl"],
    cuisineHints: ["Healthy"],
  },
  {
    id: "dessert",
    triggers: ["dessert", "desserts", "sweet", "sweets", "mithai", "meetha"],
    dishTokens: ["gulab jamun", "rasmalai", "brownie", "custard", "chikki"],
    cuisineHints: ["Desserts"],
  },
  {
    id: "snack",
    triggers: ["snack", "snacks", "chaat", "chat", "street food", "quick bite"],
    dishTokens: ["pani puri", "bhel puri", "pav bhaji", "vada pav", "dabeli", "sprouts chaat", "kathi roll", "medu vada"],
    cuisineHints: ["Street Food"],
  },
  {
    id: "chicken",
    triggers: ["chicken", "murgh"],
    dishTokens: ["chicken"],
  },
  {
    id: "mutton",
    triggers: ["mutton", "lamb", "goat", "gosht"],
    dishTokens: ["mutton", "rogan josh"],
  },
  {
    id: "seafood",
    triggers: ["seafood", "fish", "prawn", "prawns", "shrimp", "crab"],
    dishTokens: ["fish", "prawn", "crab"],
    cuisineHints: ["Seafood"],
  },
  {
    id: "egg",
    triggers: ["egg", "eggs", "anda"],
    dishTokens: ["egg"],
  },
  {
    id: "chinese",
    triggers: ["chinese", "indo chinese", "indo-chinese"],
    dishTokens: ["noodles", "fried rice", "manchurian", "chilli paneer", "kung pao", "schezwan"],
    cuisineHints: ["Chinese"],
  },
  {
    id: "south_indian",
    triggers: ["south indian", "south-indian"],
    dishTokens: ["dosa", "idli", "vada", "upma", "lemon rice", "chettinad"],
    cuisineHints: ["South Indian"],
  },
  {
    id: "north_indian",
    triggers: ["north indian", "north-indian", "punjabi"],
    dishTokens: ["paneer", "butter", "rogan josh", "dal makhani", "chole", "paratha", "jeera rice"],
    cuisineHints: ["North Indian"],
  },
  {
    id: "beverage",
    triggers: [
      "drink",
      "drinks",
      "beverage",
      "beverages",
      "cold drink",
      "soft drink",
      "soda",
      "cola",
      "coke",
      "pepsi",
      "juice",
      "lassi",
      "chai",
      "tea",
      "coffee",
      "shake",
      "milkshake",
      "smoothie",
      "mojito",
      "lemonade",
    ],
    dishTokens: ["drink", "juice", "lassi", "chai", "tea", "coffee", "shake", "soda", "cola"],
    knownEmpty: true,
  },
];

const QUERY_STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "me",
  "my",
  "i",
  "want",
  "need",
  "give",
  "show",
  "find",
  "search",
  "get",
  "order",
  "please",
  "some",
  "something",
  "for",
  "with",
  "from",
  "in",
  "at",
  "to",
  "of",
  "and",
  "or",
  "food",
  "meal",
  "dish",
  "dishes",
  "item",
  "items",
  "option",
  "options",
  "lunch",
  "dinner",
  "menu",
  "chahiye",
  "khana",
  "kuch",
  "dikhao",
  "la",
  "do",
  "karo",
  "mujhe",
]);

export function normalizeFoodText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s*\((?:regular|special|combo|large|small|half|full|mini)\)\s*$/i, "")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenizeQuery(query: string): string[] {
  return normalizeFoodText(query)
    .split(" ")
    .filter((token) => token.length >= 2 && !QUERY_STOP_WORDS.has(token));
}

export function detectCategoriesFromText(text: string): CategoryDefinition[] {
  const normalized = ` ${normalizeFoodText(text)} `;
  const matched: CategoryDefinition[] = [];
  for (const cat of FOOD_CATEGORIES) {
    if (
      cat.triggers.some((trigger) => {
        const t = trigger.toLowerCase();
        return normalized.includes(` ${t} `);
      })
    ) {
      matched.push(cat);
    }
  }
  return matched;
}

export function detectCuisineFromText(text: string): string | null {
  const normalized = ` ${normalizeFoodText(text)} `;
  for (const cuisine of DATASET_CUISINES) {
    const c = cuisine.toLowerCase();
    if (normalized.includes(` ${c} `)) {
      return cuisine;
    }
  }
  if (normalized.includes(" indo chinese ")) return "Chinese";
  if (normalized.includes(" punjabi ")) return "North Indian";
  return null;
}

export function detectCityFromText(text: string): string | null {
  const normalized = ` ${normalizeFoodText(text)} `;
  if (normalized.includes(" bangalore ")) return "Bengaluru";
  for (const city of DATASET_CITIES) {
    if (normalized.includes(` ${city.toLowerCase()} `)) {
      return city;
    }
  }
  return null;
}

export function expandQueryTerms(query: string): {
  rawQuery: string;
  tokens: string[];
  categories: CategoryDefinition[];
  expandedTokens: string[];
} {
  const rawQuery = normalizeFoodText(query);
  const tokens = tokenizeQuery(query);
  const categories = detectCategoriesFromText(rawQuery);
  const expanded = new Set<string>(tokens);

  for (const cat of categories) {
    for (const dt of cat.dishTokens) {
      expanded.add(dt.toLowerCase());
    }
  }

  return {
    rawQuery,
    tokens,
    categories,
    expandedTokens: [...expanded],
  };
}

export type RelevanceResult = {
  matched: boolean;
  score: number;
  matchReason: string | null;
};

function tokenMatchesText(token: string, text: string): boolean {
  if (text.includes(token)) return true;
  // Simple English plural stem (e.g. biryanis -> biryani, dosas -> dosa, prawns -> prawn)
  if (token.length > 4 && token.endsWith("s") && !token.endsWith("ss")) {
    const stem = token.slice(0, -1);
    if (text.includes(stem)) return true;
  }
  return false;
}

/**
 * Deterministic relevance scorer prioritizing exact dish matches over
 * partial matches over cuisine matches.
 */
export function scoreDishRelevance(
  dish: { name: string },
  restaurant: { name: string; cuisine: string },
  query: string
): RelevanceResult {
  const trimmed = query.trim();
  if (!trimmed) {
    return { matched: true, score: 0, matchReason: null };
  }

  const { rawQuery, tokens, categories, expandedTokens } =
    expandQueryTerms(trimmed);
  const dishBase = normalizeFoodText(dish.name);
  const restName = normalizeFoodText(restaurant.name);
  const restCuisine = normalizeFoodText(restaurant.cuisine);

  if (!rawQuery) {
    return { matched: true, score: 0, matchReason: null };
  }

  let score = 0;
  let matchReason: string | null = null;

  // 1. Exact base dish name match (highest priority!)
  if (dishBase === rawQuery) {
    score = 120;
    matchReason = "exact_dish";
  } else if (dishBase.includes(rawQuery) && rawQuery.length >= 3) {
    score = 90;
    matchReason = "dish_substring";
  } else if (restName.includes(rawQuery) && rawQuery.length >= 3) {
    score = 65;
    matchReason = "restaurant_name";
  }

  // Check if query represents a known multi-word cuisine or category phrase
  const exactCategoryMatch = categories.some((cat) =>
    cat.triggers.some((trigger) => rawQuery === trigger.toLowerCase())
  );
  const isCuisinePhrase =
    restCuisine === rawQuery ||
    restCuisine.includes(rawQuery) ||
    DATASET_CUISINES.some((c) => c.toLowerCase() === rawQuery);

  // 2. All explicit query tokens present in dish name
  if (score < 75 && tokens.length > 0) {
    const matchedInDish = tokens.filter((t) => tokenMatchesText(t, dishBase));
    if (matchedInDish.length === tokens.length) {
      score = Math.max(score, 75);
      matchReason = matchReason ?? "all_tokens_in_dish";
    } else if (tokens.length === 1 && matchedInDish.length === 1) {
      score = Math.max(score, 55);
      matchReason = matchReason ?? "single_token_dish_match";
    }
    // IMPORTANT: For multi-word dish queries (e.g. "paneer biryanis", "egg fried rice",
    // "prawn curry"), do NOT silently substitute a dish matching only a subset of tokens
    // (such as Kadai Paneer for paneer biryani or Schezwan Fried Rice for egg fried rice).
  }

  // 3. Synonym / cross-cuisine category dish token match ONLY when the query
  // is a single token OR an exact recognized category/cuisine phrase (e.g. "rice", "dessert", "street food").
  if (
    score === 0 &&
    (tokens.length <= 1 || exactCategoryMatch) &&
    expandedTokens.length > 0
  ) {
    const hitExpanded = expandedTokens.find((tok) => tokenMatchesText(tok, dishBase));
    if (hitExpanded) {
      score = Math.max(score, 52);
      matchReason = matchReason ?? `category_token:${hitExpanded}`;
    }
  }

  // 4. Cuisine match (boosts when already matched, or matches for explicit cuisine/category queries)
  if (restCuisine === rawQuery || restCuisine.includes(rawQuery)) {
    if (score === 0) {
      score = 38;
      matchReason = matchReason ?? "cuisine_match";
    } else {
      score += 8;
    }
  } else if (
    (tokens.length <= 1 || exactCategoryMatch || isCuisinePhrase) &&
    categories.some((cat) =>
      cat.cuisineHints?.some((hint) =>
        restCuisine.includes(hint.toLowerCase())
      )
    )
  ) {
    if (score === 0) {
      score = 32;
      matchReason = matchReason ?? "category_cuisine";
    } else {
      score += 5;
    }
  }

  // Restaurant name token match (e.g., "Spice House 7")
  if (score === 0 && tokens.length > 0) {
    const matchedInRest = tokens.filter((t) => tokenMatchesText(t, restName));
    if (matchedInRest.length === tokens.length) {
      score = 60;
      matchReason = "restaurant_tokens";
    }
  }

  return {
    matched: score > 0,
    score,
    matchReason,
  };
}
