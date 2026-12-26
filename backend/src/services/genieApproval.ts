/**
 * Deterministic server-side approval and explicit spending-limit parsing.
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
