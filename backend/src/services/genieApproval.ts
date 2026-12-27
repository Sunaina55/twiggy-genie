import { normalizeAllergen, normalizeAllergenList } from "./dietary.js";

/**
 * Deterministic server-side approval and constraint parsing.
 *
 * Security invariant: Approval is evaluated ONLY against a new raw human user
 * message — never against model-generated text or untrusted tool outputs.
 */

const NEGATION_OR_MODIFICATION_PATTERN =
  /\b(no|nope|nah|nahi|nahin|mat|don't|dont|do not|not yet|wait|stop|cancel|never ?mind|change|replace|remove|add|instead|actually|modify|update|but|maybe|later|ruko)\b/i;

const AFFIRMATIVE_PATTERN =
  /^(?:yes|yeah|yep|yup|ok|okay|sure|confirm(?:ed)?|approve[d]?|proceed|go ahead|place (?:it|order|the order)|order (?:it|now|kar ?do)|kar ?do|haan(?: ?ji)?|ha(?: ?ji)?|pakka|theek hai|thik hai|bilkul|done|yes[, ]+(?:please|confirm(?: (?:it|the order|this order|high[- ]value(?: order)?|extra|above 2000|for (?:₹|rs\.?|inr)?\s*\d+))?|go ahead|proceed|place (?:it|the order)|order it|i confirm(?: this high[- ]value(?: order)?| the order| it)?)|confirm (?:order|it|this order|high[- ]value(?: order)?|above 2000|for (?:₹|rs\.?|inr)?\s*\d+)|i confirm(?: the order| this order| this high[- ]value(?: order)?| it)?)[.! ]*$/i;

const CLEAR_REJECTION_PATTERN =
  /^(?:no|nope|nah|nahi|nahin|cancel(?: it| the order| order)?|mat karo|don't(?: order| place it)?|do not(?: order| place it)?|never ?mind|stop)[.! ]*$/i;

export function isExplicitAffirmativeMessage(rawText: string): boolean {
  const text = rawText.trim().replace(/\s+/g, " ");
  if (!text || text.includes("?")) return false;
  if (NEGATION_OR_MODIFICATION_PATTERN.test(text)) return false;
  return AFFIRMATIVE_PATTERN.test(text);
}

export function isExplicitRejectionMessage(rawText: string): boolean {
  const text = rawText.trim().replace(/\s+/g, " ");
  if (!text) return false;
  return CLEAR_REJECTION_PATTERN.test(text);
}

/**
 * Extracts explicit monetary spending caps (INR) from English or Hinglish text.
 * Carefully ignores delivery times ("within 30 minutes") and quantities.
 */
export function extractExplicitMaxTotal(rawText: string): number | null {
  const text = rawText.trim();
  if (!text) return null;

  const patterns = [
    // "under ₹300", "under Rs. 300", "below 300 rupees", "within 300" (not followed by min/mins/minute/hr)
    /\b(?:under|below|within|max(?:imum)?|at most|up to|no more than|budget(?: of| is)?|limit(?: of| is)?)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})(?!\s*(?:min(?:ute)?s?|hrs?|hours?|km|gms?|grams?|people|persons|items?|plates?|pieces?))\b/i,
    // "<= 300"
    /<=\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})\b/i,
    // Hinglish: "300 ke andar", "300 ke niche", "300 tak", "300 se kam", "300 se zyada nahi"
    /(?:₹|rs\.?|inr)?\s*(\d{2,6})\s*(?:₹|rs\.?|rupees?|rupaye)?\s*(?:ke andar|ke niche|ke neeche|tak|se kam|se zyada nahi|se upar nahi)\b/i,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (match?.[1]) {
      const value = Number(match[1]);
      if (Number.isInteger(value) && value >= 1 && value <= 100000) {
        return value;
      }
    }
  }

  return null;
}

export function clearsExplicitMaxTotal(rawText: string): boolean {
  return /\b(?:no budget limit|remove budget limit|ignore budget limit|any budget|budget doesn't matter)\b/i.test(
    rawText
  );
}

/**
 * Detects explicit user approval to raise a spending limit after a Stage B
 * budget fallback prompt (e.g. "Yes, increase my budget to 200", "Sure, go ahead").
 */
export function parseBudgetIncreaseApproval(rawText: string): {
  approved: boolean;
  explicitNewBudget: number | null;
} {
  const text = rawText.trim().replace(/\s+/g, " ");
  if (!text || text.includes("?")) {
    return { approved: false, explicitNewBudget: null };
  }
  if (/\b(?:no|nope|nah|nahi|nahin|don't|dont|do not|keep|stay|cancel|stop|mat)\b/i.test(text)) {
    return { approved: false, explicitNewBudget: null };
  }

  // Explicit numeric increase: "increase budget to 200", "yes make budget 180", "raise it to ₹220", "budget 200 is fine"
  const numMatch =
    text.match(
      /\b(?:increase|raise|bump|set|make|update|change|stretch|extend|allow|go up to|ok with|okay with|fine with)\b[^0-9]{0,30}(?:₹|rs\.?|inr)?\s*(\d{2,6})\b/i
    ) ??
    text.match(
      /\bbudget\b[^0-9]{0,20}(?:to\s*)?(?:₹|rs\.?|inr)?\s*(\d{2,6})\s*(?:is fine|is okay|is ok|works|please|rupees?|rs\.?|inr)?\b/i
    );
  if (numMatch?.[1]) {
    const val = Number(numMatch[1]);
    if (Number.isInteger(val) && val >= 1 && val <= 100000) {
      return { approved: true, explicitNewBudget: val };
    }
  }

  // Plain affirmative / Hinglish budget-increase approval
  const plainApproval =
    /^(?:yes|yeah|yep|yup|ok|okay|sure|go ahead|proceed|haan(?: ?ji)?|ha(?: ?ji)?|theek hai|thik hai|bilkul|please)(?:[, ]+(?:please|increase(?: (?:it|my budget|the budget))?|raise(?: (?:it|my budget|the budget))?|badha do|go ahead|proceed|that works|works for me|show (?:me |it|them)|do it))?[.! ]*$/i;
  if (
    plainApproval.test(text) ||
    /\b(?:increase|raise|stretch)\s+(?:my |the )?budget\b/i.test(text) ||
    /\bbudget\s+badha\s*do\b/i.test(text)
  ) {
    return { approved: true, explicitNewBudget: null };
  }

  return { approved: false, explicitNewBudget: null };
}

/**
 * Detects explicit user approval to switch cuisines after no eligible options
 * were found in the originally requested cuisine.
 */
export function isExplicitCuisineSwitchApproval(rawText: string): boolean {
  const text = rawText.trim().replace(/\s+/g, " ");
  if (!text || text.includes("?")) return false;
  if (/\b(?:no|nope|nah|nahi|nahin|don't|dont|do not|cancel|stop|mat)\b/i.test(text)) {
    return false;
  }
  return /\b(?:other cuisines?|different cuisines?|another cuisine|any cuisine|switch cuisine|try something else|show other options|explore other|dusra cuisine|kuch aur)\b/i.test(
    text
  );
}

/**
 * Extracts delivery time caps (minutes) from English or Hinglish text.
 */
export function extractMaxEtaMinutes(rawText: string): number | null {
  const text = rawText.trim();
  if (!text) return null;

  const patterns = [
    /\b(?:within|under|in|less than|below|max(?:imum)?)\s*(\d{1,3})\s*(?:min(?:ute)?s?|mins?)\b/i,
    /\b(\d{1,3})\s*(?:min(?:ute)?s?|mins?)\s*(?:ke andar|tak|or less|max)\b/i,
  ];

  for (const regex of patterns) {
    const match = text.match(regex);
    if (match?.[1]) {
      const value = Number(match[1]);
      if (Number.isInteger(value) && value >= 5 && value <= 180) {
        return value;
      }
    }
  }
  return null;
}

const KNOWN_ALLERGEN_TERMS = [
  "tree nuts",
  "tree nut",
  "tree-nuts",
  "tree-nut",
  "treenuts",
  "treenut",
  "groundnuts",
  "groundnut",
  "peanuts",
  "peanut",
  "shellfish",
  "shell fish",
  "prawns",
  "prawn",
  "shrimp",
  "dairy",
  "milk",
  "gluten",
  "wheat",
  "soybean",
  "soya",
  "soy",
  "eggs",
  "egg",
  "nuts",
];

/**
 * Extracts explicitly excluded allergens mentioned in a chat message and
 * normalizes aliases using the shared backend dietary utility.
 */
export function extractAllergensFromMessage(rawText: string): string[] {
  const text = rawText.toLowerCase();
  if (!text.trim()) return [];

  const found: string[] = [];
  for (const term of KNOWN_ALLERGEN_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const patterns = [
      new RegExp(`\\b(?:no|without|avoid|exclude|skip|bina|allergic to|allergy to)\\s+${escaped}\\b`, "i"),
      new RegExp(`\\b${escaped}[-\\s]?free\\b`, "i"),
      new RegExp(`\\b${escaped}\\s+(?:nahi|mat|allergy)\\b`, "i"),
    ];
    if (patterns.some((p) => p.test(text))) {
      found.push(normalizeAllergen(term));
    }
  }

  // Also capture chained allergen lists after negation/allergy cues:
  // e.g. "without peanuts or dairy", "no peanut, dairy, and soy", "allergic to egg or shellfish"
  const clauseRegex =
    /\b(?:no|without|avoid|exclude|skip|bina|allergic to|allergy to)\s+([^.;!?]+?)(?=\s+(?:under|below|within|for|from|budget|limit|that|arrives?|delivered|delivery|spicy|mild|quick|light)\b|$)/gi;
  let clauseMatch: RegExpExecArray | null;
  while ((clauseMatch = clauseRegex.exec(text)) !== null) {
    const clause = clauseMatch[1];
    // Only split on conjunctions / commas so unrelated prose doesn't leak in
    const parts = clause.split(/\s*(?:,|\/|\band\b|\bor\b|\baur\b|\bya\b)\s*/i);
    for (const part of parts) {
      const cleaned = part.trim();
      for (const term of KNOWN_ALLERGEN_TERMS) {
        const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`^${escaped}$`, "i").test(cleaned)) {
          found.push(normalizeAllergen(term));
        }
      }
    }
  }

  return normalizeAllergenList(found);
}

/**
 * Extracts spice preferences from English or Hinglish text.
 */
export function extractSpiceConstraint(rawText: string): {
  minSpice?: number;
  maxSpice?: number;
} {
  const text = rawText.toLowerCase();
  if (
    /\b(?:less spicy|not spicy|non[- ]spicy|no spice|mild|kam teekha|kam mirchi|not too spicy)\b/i.test(
      text
    )
  ) {
    return { maxSpice: 2 };
  }
  if (/\b(?:spicy|extra spicy|very spicy|hot|teekha|tikha|mirchi)\b/i.test(text)) {
    return { minSpice: 3 };
  }
  return {};
}
