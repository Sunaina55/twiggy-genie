import type {
  Cart,
  ChatStateSnapshot,
  DietType,
  MenuResponse,
  Order,
  OrderPreview,
  RestaurantSearchResponse,
  User,
} from "../types";

export const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:4000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "twiggy_genie_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (rest.body && !reqHeaders.has("Content-Type")) {
    reqHeaders.set("Content-Type", "application/json");
  }
  const activeToken = token !== undefined ? token : getStoredToken();
  if (activeToken) {
    reqHeaders.set("Authorization", `Bearer ${activeToken}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...rest,
      headers: reqHeaders,
    });
  } catch {
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the Twiggy Genie backend. Make sure the server is running."
    );
  }

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await res.json().catch(() => null)
    : null;

  if (!res.ok) {
    const message =
      (data && typeof data.error === "string" && data.error) ||
      `Request failed (${res.status})`;
    const code =
      (data && typeof data.code === "string" && data.code) ||
      `HTTP_${res.status}`;
    throw new ApiError(res.status, code, message, data?.details);
  }

  return data as T;
}

// Auth & Profile
export function signup(payload: {
  name: string;
  email: string;
  password: string;
  city: string;
  diet: DietType;
  allergens: string[];
  budget: number;
  address?: string | null;
}) {
  return apiFetch<{ token: string; user: User }>("/api/auth/signup", {
    method: "POST",
    token: null,
    body: JSON.stringify(payload),
  });
}

export function login(payload: { email: string; password: string }) {
  return apiFetch<{ token: string; user: User }>("/api/auth/login", {
    method: "POST",
    token: null,
    body: JSON.stringify(payload),
  });
}

export function fetchProfile() {
  return apiFetch<{ user: User }>("/api/profile");
}

export function updateProfile(payload: {
  name?: string;
  city?: string;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  diet?: DietType;
  allergens?: string[];
  budget?: number;
}) {
  return apiFetch<{ user: User }>("/api/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

// Restaurants & Menu
export type RestaurantQuery = {
  city?: string;
  cuisine?: string;
  minRating?: number;
  priceBand?: number;
  maxPriceBand?: number;
  maxPrice?: number;
  diet?: DietType;
  excludeAllergens?: string[];
  minSpice?: number;
  maxSpice?: number;
  maxEta?: number;
  openOnly?: boolean;
  q?: string;
  sort?: "rating" | "eta" | "price";
  limit?: number;
  offset?: number;
};

export function searchRestaurants(query: RestaurantQuery = {}) {
  const params = new URLSearchParams();
  if (query.city) params.set("city", query.city);
  if (query.cuisine) params.set("cuisine", query.cuisine);
  if (query.minRating !== undefined) params.set("minRating", String(query.minRating));
  if (query.priceBand !== undefined) params.set("priceBand", String(query.priceBand));
  if (query.maxPriceBand !== undefined) params.set("maxPriceBand", String(query.maxPriceBand));
  if (query.maxPrice !== undefined) params.set("maxPrice", String(query.maxPrice));
  if (query.diet) params.set("diet", query.diet);
  if (query.excludeAllergens && query.excludeAllergens.length > 0) {
    params.set("excludeAllergens", query.excludeAllergens.join(","));
  }
  if (query.minSpice !== undefined) params.set("minSpice", String(query.minSpice));
  if (query.maxSpice !== undefined) params.set("maxSpice", String(query.maxSpice));
  if (query.maxEta !== undefined) params.set("maxEta", String(query.maxEta));
  if (query.openOnly !== undefined) params.set("openOnly", String(query.openOnly));
  if (query.q) params.set("q", query.q);
  if (query.sort) params.set("sort", query.sort);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.offset !== undefined) params.set("offset", String(query.offset));

  const qs = params.toString();
  return apiFetch<RestaurantSearchResponse>(
    `/api/restaurants${qs ? `?${qs}` : ""}`
  );
}

export function fetchRestaurantMenu(
  restaurantId: string,
  filters: {
    q?: string;
    maxPrice?: number;
    maxSpice?: number;
    minSpice?: number;
    maxEta?: number;
    suitableOnly?: boolean;
  } = {}
) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.maxPrice !== undefined) params.set("maxPrice", String(filters.maxPrice));
  if (filters.minSpice !== undefined) params.set("minSpice", String(filters.minSpice));
  if (filters.maxSpice !== undefined) params.set("maxSpice", String(filters.maxSpice));
  if (filters.maxEta !== undefined) params.set("maxEta", String(filters.maxEta));
  if (filters.suitableOnly !== undefined) params.set("suitableOnly", String(filters.suitableOnly));
  const qs = params.toString();
  return apiFetch<MenuResponse>(
    `/api/restaurants/${encodeURIComponent(restaurantId)}/menu${qs ? `?${qs}` : ""}`
  );
}

// Cart
export function fetchCart() {
  return apiFetch<Cart>("/api/cart");
}

export function addDishToCart(payload: {
  dishId: string;
  quantity: number;
  replaceCart?: boolean;
}) {
  return apiFetch<Cart>("/api/cart/items", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCartQuantity(dishId: string, quantity: number) {
  return apiFetch<Cart>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });
}

export function removeDishFromCart(dishId: string) {
  return apiFetch<Cart>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
    method: "DELETE",
  });
}

export function clearUserCart() {
  return apiFetch<Cart>("/api/cart", {
    method: "DELETE",
  });
}

// Orders
export function createOrderPreview(maxTotal?: number) {
  return apiFetch<OrderPreview>("/api/orders/preview", {
    method: "POST",
    body: JSON.stringify(maxTotal !== undefined ? { maxTotal } : {}),
  });
}

export function placeOrder(payload: {
  confirmationId: string;
  confirmed: boolean;
  confirmExtra?: boolean;
  confirmOverBudget?: boolean;
  maxTotal?: number;
}) {
  return apiFetch<Order>("/api/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchOrders(limit = 30, offset = 0) {
  return apiFetch<{ total: number; limit: number; offset: number; orders: Order[] }>(
    `/api/orders?limit=${limit}&offset=${offset}`
  );
}

export function fetchOrderById(orderId: string) {
  return apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}`);
}

export function cancelOrder(orderId: string, reason?: string) {
  return apiFetch<Order>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    body: JSON.stringify(reason ? { reason } : {}),
  });
}

// Chat SSE
export function fetchChatState() {
  return apiFetch<ChatStateSnapshot>("/api/chat/state");
}

export function clearChatHistory() {
  return apiFetch<{ cleared: boolean }>("/api/chat/history", {
    method: "DELETE",
  });
}

export type ChatSseEvent =
  | { type: "meta"; data: Record<string, unknown> }
  | { type: "text"; data: { delta: string } }
  | { type: "tool_call"; data: { toolCallId: string; toolName: string; input: unknown } }
  | {
      type: "tool_result";
      data: {
        toolCallId: string;
        toolName: string;
        isError: boolean;
        output: unknown;
      };
    }
  | { type: "approval_required"; data: Record<string, unknown> }
  | {
      type: "recommendations";
      data: {
        exactMatches: {
          restaurants: unknown[];
          dishes: unknown[];
          dishFamilies?: unknown[];
        };
        budgetFallback: Record<string, unknown> | null;
        noMatchReason: string | null;
        suggestions?: string[];
        singleFamilyOnly?: boolean;
        preservedCuisine: string | null;
        activeMaxTotal: number | null;
      };
    }
  | { type: "error"; data: { code: string; message: string } }
  | {
      type: "done";
      data: {
        reply: string;
        toolCallsCount: number;
        approvalStage: string | null;
        pendingConfirmationId: string | null;
        finishReason: string;
      };
    };

export async function streamChatMessage(
  message: string,
  onEvent: (event: ChatSseEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const token = getStoredToken();
  if (!token) {
    throw new ApiError(401, "UNAUTHORIZED", "Please sign in to chat with Genie.");
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ message }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the Twiggy Genie chat endpoint."
    );
  }

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(
      res.status,
      (data && typeof data.code === "string" && data.code) || `HTTP_${res.status}`,
      (data && typeof data.error === "string" && data.error) ||
        `Chat request failed (${res.status})`
    );
  }

  if (!res.body) {
    throw new ApiError(500, "NO_STREAM", "Server did not return a response stream.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? "";

    for (const block of blocks) {
      const lines = block.split(/\r?\n/);
      let eventType = "";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!eventType || dataLines.length === 0) continue;
      try {
        const parsed = JSON.parse(dataLines.join("\n"));
        onEvent({ type: eventType, data: parsed } as ChatSseEvent);
      } catch {
        // skip malformed chunk
      }
    }
  }
}
