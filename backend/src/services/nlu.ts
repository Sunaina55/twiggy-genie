import { normalizeAllergenList, type DietType } from "./dietary.js";
import {
  detectCategoriesFromText,
  detectCityFromText,
  detectCuisineFromText,
  normalizeFoodText,
} from "./foodTaxonomy.js";
import {
  clearsExplicitMaxTotal,
  extractAllergensFromMessage,
  extractExplicitMaxTotal,
  extractMaxEtaMinutes,
  extractSpiceConstraint,
  isExplicitAffirmativeMessage,
  isExplicitRejectionMessage,
} from "./genieApproval.js";

export type UserIntentType =
  | "confirm"
  | "reject"
  | "track"
  | "cancel"
  | "add_to_cart"
  | "modify_cart"
  | "clarify"
  | "order"
  | "search";

export type ParsedUserRequest = {
  rawMessage: string;
  intent: UserIntentType;
  dishQuery: string | null;
  category: string | null;
  cuisine: string | null;
  city: string | null;
  diet: DietType | null;
  allergensToExclude: string[];
  maxTotal: number | null;
  clearsMaxTotal: boolean;
  maxEta: number | null;
  minSpice: number | null;
  maxSpice: number | null;
  quantity: number | null;
  selectedDishIndex: number | null;
  wantsAddToCart: boolean;
  isFollowUp: boolean;
  wantsCheaper: boolean;
  wantsLessSpicy: boolean;
  wantsSimilar: boolean;
  wantsAddDrink: boolean;
  wantsRemoveDish: boolean;
  isAmbiguous: boolean;
  explicitRequirements: string[];
  flexiblePreferences: string[];
};

const WORD_QUANTITIES: Readonly<Record<string, number>> = {
  one: 1,
  ek: 1,
  single: 1,
  two: 2,
  do: 2,
  pair: 2,
  double: 2,
  three: 3,
  teen: 3,
  four: 4,
  chaar: 4,
  five: 5,
  paanch: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  das: 10,
};

function extractQuantity(text: string): number | null {
  const lower = text.toLowerCase();
  // Avoid confusing "under 300 rupees", "30 minutes", or restaurant/dish IDs like R001/D0001
  const cleaned = lower
    .replace(/\b[rd]\d{3,4}\b/g, " ")
    .replace(/\b(?:under|below|within|max(?:imum)?|budget|limit)\s*(?:₹|rs\.?|inr)?\s*\d+\b/g, " ")
    .replace(/\b\d+\s*(?:rupees?|rupaye|rs\.?|inr|min(?:ute)?s?|mins?|hrs?|hours?)\b/g, " ");

  const makeItMatch = cleaned.match(
    /\b(?:make it|for|qty|quantity|order|add|want|get)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|chaar|paanch|das)\b/i
  );
  if (makeItMatch?.[1]) {
    const raw = makeItMatch[1].toLowerCase();
    const n = WORD_QUANTITIES[raw] ?? Number(raw);
    if (Number.isInteger(n) && n >= 1 && n <= 50) return n;
  }

  const countBeforeDish = cleaned.match(/\b(\d{1,2})\s+(?:of|x|×|plates?|bowls?|orders?|paneer|veg|chicken|mutton|egg|masala|dosa|biryani|idli|vada|paratha|noodles)\b/i);
  if (countBeforeDish?.[1]) {
    const n = Number(countBeforeDish[1]);
    if (Number.isInteger(n) && n >= 1 && n <= 50) return n;
  }

  return null;
}

function extractExplicitDiet(text: string): DietType | null {
  const lower = text.toLowerCase();
  if (/\b(?:jain|jain[- ]friendly)\b/i.test(lower)) return "jain";
  if (/\b(?:eggetarian|egg[- ]only)\b/i.test(lower)) return "eggetarian";
  if (/\b(?:vegetarian|pure veg|strictly veg|\bveg\b|shakahari)\b/i.test(lower)) {
    return "veg";
  }
  if (/\b(?:non[- ]?veg|nonveg)\b/i.test(lower)) return "nonveg";
  return null;
}

function extractDishQuery(text: string, matchedCategoryId: string | null): string | null {
  // Check explicit dish ID first
  const dishIdMatch = text.match(/\b(D\d{4})\b/i);
  if (dishIdMatch) return dishIdMatch[1].toUpperCase();

  // Check explicit restaurant ID
  const restIdMatch = text.match(/\b(R\d{3})\b/i);
  if (restIdMatch && !/\b(?:dish|menu|show|from)\s+/i.test(text)) {
    return restIdMatch[1].toUpperCase();
  }

  // Strip constraint clauses to isolate the food request cleanly
  let cleaned = text
    .replace(/\b(?:under|below|within|max(?:imum)?|at most|up to|budget(?: of| is)?|limit(?: of| is)?)\s*(?:₹|rs\.?|inr)?\s*\d{1,6}(?:\s*(?:rupees?|rupaye|rs\.?|inr|min(?:ute)?s?|mins?))?\b/gi, " ")
    .replace(/\b(?:no|without|avoid|exclude|skip|bina|allergic to|allergy to)\s+(?:tree nuts?|treenuts?|peanuts?|groundnuts?|dairy|milk|gluten|wheat|shellfish|prawns?|shrimp|soybean|soya|soy|eggs?|nuts?)\b/gi, " ")
    .replace(/\b(?:gluten|dairy|peanut|nut|soy|egg|shellfish)[- ]free\b/gi, " ")
    .replace(/\b(?:i am|i'm)\s+(?:a\s+)?(?:vegetarian|veg|jain|eggetarian|non[- ]?veg)\b/gi, " ")
    .replace(/\b\d+\s*(?:rupees?|rupaye|rs\.?|inr|min(?:ute)?s?|mins?)\b/gi, " ")
    .replace(/\b(?:i|i'm|im|my|we|us|you|it|this|that|order|show|find|search|get|give|want|need|suggest|recommend|please|plz|me|a|an|the|for|with|from|in|at|to|of|and|or|is|am|are|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|chaar|paanch|das|something|anything|nice|good|tasty|yummy|arrives?|delivered|delivery|spicy|mild|less spicy|not spicy|kam teekha|quick|fast|light|cheap|cheaper|sasta|vegetarian|veg|jain|non[- ]?veg|food|meal|dish|dishes|dinner|lunch|breakfast|restaurant|open now|office|home|bengaluru|bangalore|mumbai|delhi|hyderabad|pune|chennai|rupees|rupaye|rs|inr|ke andar|tak|chahiye|khana|kuch|dikhao|mujhe|bhi)\b/gi, " ")
    .replace(/\b(?:R\d{3}|D\d{4})\b/gi, " ")
    .replace(/\b\d+\b/g, " ");

  cleaned = normalizeFoodText(cleaned);
  if (cleaned.length >= 3) {
    return cleaned;
  }

  // Fall back to semantic category name (e.g. "rice", "dessert", "biryani", "beverage")
  if (matchedCategoryId && matchedCategoryId !== "light") {
    return matchedCategoryId.replace(/_/g, " ");
  }

  return null;
}

function extractSelectedDishIndex(text: string): number | null {
  const lower = text.toLowerCase();
  if (/\b(?:first(?: one)?|1st(?: one)?|pehle(?: wala)?|pehla(?: wala)?|option\s*1|#1)\b/i.test(lower)) {
    return 0;
  }
  if (/\b(?:second(?: one)?|2nd(?: one)?|dusra(?: wala)?|doosra(?: wala)?|option\s*2|#2)\b/i.test(lower)) {
    return 1;
  }
  if (/\b(?:third(?: one)?|3rd(?: one)?|teesra(?: wala)?|option\s*3|#3)\b/i.test(lower)) {
    return 2;
  }
  if (/\b(?:fourth(?: one)?|4th(?: one)?|chautha(?: wala)?|option\s*4|#4)\b/i.test(lower)) {
    return 3;
  }
  if (/\b(?:last(?: one)?|aakhri(?: wala)?)\b/i.test(lower)) {
    return -1;
  }
  return null;
}

export function parseUserRequest(
  rawMessage: string,
  hasContext: {
    hasLastDishOrCart: boolean;
    hasPendingApproval: boolean;
  } = { hasLastDishOrCart: false, hasPendingApproval: false }
): ParsedUserRequest {
  const message = rawMessage.trim();
  const lower = message.toLowerCase();

  const maxTotal = extractExplicitMaxTotal(message);
  const clearsMax = clearsExplicitMaxTotal(message);
  const maxEta = extractMaxEtaMinutes(message);
  const allergensToExclude = normalizeAllergenList(extractAllergensFromMessage(message));
  const spice = extractSpiceConstraint(message);
  const quantity = extractQuantity(message);
  const diet = extractExplicitDiet(message);
  const cuisine = detectCuisineFromText(message);
  const city = detectCityFromText(message);
  const categories = detectCategoriesFromText(message);
  const primaryCategory = categories[0]?.id ?? null;

  const selectedDishIndex = extractSelectedDishIndex(message);
  const wantsCheaper = /\b(?:cheaper|less expensive|lower price|sasta|kam price|kam daam)\b/i.test(lower);
  const wantsLessSpicy = /\b(?:less spicy|milder|not spicy|kam teekha|kam mirchi)\b/i.test(lower);
  const wantsSimilar = /\b(?:something similar|similar dish|like that|iske jaisa|similar option)\b/i.test(lower);
  const wantsAddDrink = categories.some((c) => c.id === "beverage");
  const wantsRemoveDish = /\b(?:remove|delete|drop|hata do|hatao)\b/i.test(lower);
  const wantsAddToCart =
    !wantsRemoveDish &&
    (/\b(?:add to cart|add .+ to (?:my )?cart|put .+ in (?:my )?cart|i'?ll take|select|pick)\b/i.test(lower) ||
      /^\s*add\s+/i.test(lower));
  const explicitlyAsksToOrder =
    /\b(?:order|buy|place (?:an |the )?order|checkout|get me|i want to order|mangwa do)\b/i.test(
      lower
    ) && !/\b(?:suggest|recommend|show|find|what should|browse|explore|options?)\b/i.test(lower);

  const isFollowUp =
    wantsCheaper ||
    wantsLessSpicy ||
    wantsSimilar ||
    wantsRemoveDish ||
    selectedDishIndex !== null ||
    /\b(?:make it|instead|replace|swap|change it|add a drink|this one|that one|add it)\b/i.test(
      lower
    );

  let intent: UserIntentType = "search";
  if (hasContext.hasPendingApproval && isExplicitAffirmativeMessage(message)) {
    intent = "confirm";
  } else if (hasContext.hasPendingApproval && isExplicitRejectionMessage(message)) {
    intent = "reject";
  } else if (/\b(?:where is my order|track|order status|mera order kahan|status of order)\b/i.test(lower)) {
    intent = "track";
  } else if (/\bcancel\b/i.test(lower) && !hasContext.hasPendingApproval) {
    intent = "cancel";
  } else if (wantsAddToCart) {
    intent = "add_to_cart";
  } else if (
    wantsRemoveDish ||
    /\b(?:make it|replace|swap|update quantity|change quantity|add a drink)\b/i.test(lower)
  ) {
    intent = "modify_cart";
  } else if (explicitlyAsksToOrder) {
    intent = "order";
  } else if (selectedDishIndex !== null && hasContext.hasLastDishOrCart) {
    intent = "add_to_cart";
  }

  // If the user explicitly named a cuisine (e.g. "South Indian food under 120"),
  // keep dishQuery focused on an actual dish/category (NOT redundantly mirroring the cuisine name).
  let dishQuery = extractDishQuery(message, primaryCategory);
  if (
    dishQuery &&
    cuisine &&
    normalizeFoodText(dishQuery) === normalizeFoodText(cuisine)
  ) {
    dishQuery = null;
  }

  const vagueOnly =
    /^(?:something|anything|kuch)\s+(?:nice|good|tasty|yummy|accha|achha|badiya|great|else)?[.! ]*$/i.test(
      message
    ) ||
    /^(?:hi|hello|hey|help|surprise me)[.! ]*$/i.test(message);

  const makeItWithoutContext =
    /^(?:make it|double it|add one more)\b/i.test(message) &&
    !hasContext.hasLastDishOrCart;

  const isAmbiguous =
    (vagueOnly && !dishQuery && !cuisine && !primaryCategory) ||
    makeItWithoutContext;

  if (isAmbiguous) {
    intent = "clarify";
  }

  const explicitRequirements: string[] = [];
  const flexiblePreferences: string[] = [];

  if (diet) explicitRequirements.push(`diet=${diet}`);
  if (allergensToExclude.length > 0) {
    explicitRequirements.push(`excludeAllergens=${allergensToExclude.join(",")}`);
  }
  if (maxTotal !== null) explicitRequirements.push(`maxTotal=INR ${maxTotal}`);
  if (maxEta !== null) explicitRequirements.push(`maxEta=${maxEta}m`);
  if (cuisine) explicitRequirements.push(`cuisine=${cuisine}`);
  if (spice.minSpice !== undefined) explicitRequirements.push(`minSpice=${spice.minSpice}`);
  if (spice.maxSpice !== undefined) explicitRequirements.push(`maxSpice=${spice.maxSpice}`);
  if (dishQuery) explicitRequirements.push(`query=${dishQuery}`);
  if (quantity !== null) explicitRequirements.push(`quantity=${quantity}`);

  if (/\b(?:light|halka)\b/i.test(lower)) flexiblePreferences.push("light meal");
  if (/\b(?:quick|fast|jaldi)\b/i.test(lower)) flexiblePreferences.push("fast delivery");
  if (/\b(?:popular|best|top[- ]rated|recommended)\b/i.test(lower)) {
    flexiblePreferences.push("high rating");
  }
  if (wantsCheaper) flexiblePreferences.push("lower price");
  if (wantsSimilar) flexiblePreferences.push("similar dish");

  return {
    rawMessage: message,
    intent,
    dishQuery,
    category: primaryCategory,
    cuisine,
    city,
    diet,
    allergensToExclude,
    maxTotal,
    clearsMaxTotal: clearsMax,
    maxEta,
    minSpice: spice.minSpice ?? null,
    maxSpice: spice.maxSpice ?? null,
    quantity,
    selectedDishIndex,
    wantsAddToCart,
    isFollowUp,
    wantsCheaper,
    wantsLessSpicy,
    wantsSimilar,
    wantsAddDrink,
    wantsRemoveDish,
    isAmbiguous,
    explicitRequirements,
    flexiblePreferences,
  };
}
