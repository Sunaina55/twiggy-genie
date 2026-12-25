/**
 * Delivery ETA calculation helpers using Haversine great-circle distance.
 *
 * Assumptions:
 * - Average urban delivery speed: 25 km/h (DELIVERY_SPEED_KMH).
 * - Travel time is rounded up to the nearest whole minute with a minimum of 1 minute.
 * - Total ETA = max(dish prep_minutes) + travelMinutes.
 * - When a user (e.g., an evaluation user) has no coordinates saved, we fall back
 *   to well-known central coordinates for their city and explicitly mark the
 *   location as estimated (`isEstimatedLocation: true`). Estimated coordinates
 *   are never presented as an exact delivery address.
 */

export const DELIVERY_SPEED_KMH = 25;
const EARTH_RADIUS_KM = 6371;

export const DEFAULT_CITY_COORDINATES: Readonly<
  Record<string, { city: string; lat: number; lng: number }>
> = {
  bengaluru: { city: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  bangalore: { city: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  mumbai: { city: "Mumbai", lat: 19.076, lng: 72.8777 },
  delhi: { city: "Delhi", lat: 28.6139, lng: 77.209 },
  hyderabad: { city: "Hyderabad", lat: 17.385, lng: 78.4867 },
  pune: { city: "Pune", lat: 18.5204, lng: 73.8567 },
  chennai: { city: "Chennai", lat: 13.0827, lng: 80.2707 },
};

export type LocationSource =
  | "user_coordinates"
  | "default_city_center"
  | "unavailable";

export type ResolvedLocation = {
  lat: number | null;
  lng: number | null;
  source: LocationSource;
  isEstimated: boolean;
  note: string | null;
};

export type DeliveryEstimate = {
  prepMinutes: number;
  travelMinutes: number | null;
  etaMinutes: number | null;
  distanceKm: number | null;
  assumedSpeedKmh: number;
  locationSource: LocationSource;
  isEstimatedLocation: boolean;
  locationNote: string | null;
  deliveryLat: number | null;
  deliveryLng: number | null;
};

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  return EARTH_RADIUS_KM * c;
}

export function resolveDeliveryLocation(input: {
  city?: string | null;
  lat?: number | null;
  lng?: number | null;
}): ResolvedLocation {
  if (
    typeof input.lat === "number" &&
    Number.isFinite(input.lat) &&
    typeof input.lng === "number" &&
    Number.isFinite(input.lng)
  ) {
    return {
      lat: input.lat,
      lng: input.lng,
      source: "user_coordinates",
      isEstimated: false,
      note: null,
    };
  }

  const key = input.city?.trim().toLowerCase() ?? "";
  const fallback = DEFAULT_CITY_COORDINATES[key];
  if (fallback) {
    return {
      lat: fallback.lat,
      lng: fallback.lng,
      source: "default_city_center",
      isEstimated: true,
      note: `Estimated from default ${fallback.city} city-center coordinates (not an exact address). Assumed delivery speed: ${DELIVERY_SPEED_KMH} km/h.`,
    };
  }

  return {
    lat: null,
    lng: null,
    source: "unavailable",
    isEstimated: true,
    note: "No user coordinates or default city-center coordinates available to estimate travel time.",
  };
}

export function calculateTravelEstimate(
  restaurant: { lat: number; lng: number },
  location: ResolvedLocation
): {
  distanceKm: number | null;
  travelMinutes: number | null;
} {
  if (location.lat === null || location.lng === null) {
    return { distanceKm: null, travelMinutes: null };
  }

  const rawKm = haversineDistanceKm(
    location.lat,
    location.lng,
    restaurant.lat,
    restaurant.lng
  );
  const distanceKm = Number(rawKm.toFixed(2));
  const travelMinutes = Math.max(
    1,
    Math.ceil((rawKm / DELIVERY_SPEED_KMH) * 60)
  );

  return { distanceKm, travelMinutes };
}

export function calculateDeliveryEta(
  restaurant: { lat: number; lng: number },
  prepMinutes: number,
  location: ResolvedLocation
): DeliveryEstimate {
  const { distanceKm, travelMinutes } = calculateTravelEstimate(
    restaurant,
    location
  );

  return {
    prepMinutes,
    travelMinutes,
    etaMinutes: travelMinutes === null ? null : prepMinutes + travelMinutes,
    distanceKm,
    assumedSpeedKmh: DELIVERY_SPEED_KMH,
    locationSource: location.source,
    isEstimatedLocation: location.isEstimated,
    locationNote: location.note,
    deliveryLat: location.lat,
    deliveryLng: location.lng,
  };
}
