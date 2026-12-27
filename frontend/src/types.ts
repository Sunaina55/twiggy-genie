export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export type User = {
  id: string;
  name: string;
  email: string;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string[];
  budget: number;
  createdAt: string;
};

export type DeliveryInfo = {
  prepMinutes?: number;
  minPrepMinutes?: number;
  travelMinutes: number | null;
  etaMinutes?: number | null;
  distanceKm: number | null;
  assumedSpeedKmh: number;
  locationSource: "user_coordinates" | "default_city_center" | "unavailable" | string;
  isEstimatedLocation: boolean;
  locationNote?: string | null;
  deliveryAddress?: string | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
};

export type RestaurantSummary = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  lat: number;
  lng: number;
  matchingDishCount: number;
  minDishPrice: number | null;
  maxDishPrice: number | null;
  delivery: DeliveryInfo;
};

export type RestaurantSearchResponse = {
  total: number;
  limit: number;
  offset: number;
  appliedFilters: {
    city: string | null;
    diet: DietType | null;
    excludedAllergens: string[];
    maxPrice: number | null;
    minSpice: number | null;
    maxSpice: number | null;
    maxEta: number | null;
    openOnly: boolean;
  };
  deliveryLocation: {
    source: string;
    isEstimated: boolean;
    note: string | null;
  };
  restaurants: RestaurantSummary[];
};

export type DietaryCheck = {
  compatible: boolean;
  dietViolation: boolean;
  matchedAllergens: string[];
  reasons: string[];
};

export type Dish = {
  id: string;
  restaurantId: string;
  restaurantName?: string;
  cuisine?: string;
  familyOptionCount?: number;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  etaMinutes: number | null;
  travelMinutes: number | null;
  distanceKm: number | null;
  dietaryCheck: DietaryCheck;
};

export type MenuResponse = {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    openHours: string;
    isOpen: boolean;
    priceBand: number;
    lat: number;
    lng: number;
    summary: string;
  };
  delivery: DeliveryInfo;
  dishCount: number;
  dishes: Dish[];
};

export type CartItem = {
  dishId: string;
  dishName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepMinutes: number;
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  dietaryCheck: DietaryCheck;
};

export type Cart = {
  cartId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
    rating: number;
    priceBand: number;
  } | null;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  userBudget: number;
  withinBudget: boolean;
  budgetExceeded: boolean;
  requiresExtraConfirmation: boolean;
  delivery: DeliveryInfo | null;
  safetyChecks: {
    allCompatible: boolean;
    restaurantOpen: boolean;
    issues: string[];
  };
  updatedAt: string | null;
};

export type OrderPreview = {
  confirmationId: string;
  restaurant: NonNullable<Cart["restaurant"]>;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
    prepMinutes: number;
    vegType: string;
    jainFriendly: boolean;
    allergens: string[];
  }>;
  subtotal: number;
  deliveryFee: number;
  total: number;
  userBudget: number;
  explicitMaxTotal: number | null;
  budgetExceeded: boolean;
  requiresConfirmation: boolean;
  requiresExtraConfirmation: boolean;
  confirmed: boolean;
  expiresAt: string;
  deliveryAddress: string | null;
  delivery: DeliveryInfo;
  warnings: string[];
};

export type Order = {
  id: string;
  restaurantId: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
  } | null;
  confirmationId: string | null;
  status: OrderStatus;
  nextStatus: string | null;
  nextStatusAt: string | null;
  stageScheduleSeconds: {
    ACCEPTED: number;
    PREPARING: number;
    OUT_FOR_DELIVERY: number;
    DELIVERED: number;
  };
  subtotal: number;
  deliveryFee: number;
  total: number;
  delivery: DeliveryInfo;
  items: OrderPreview["items"];
  statusHistory: Array<{
    status: OrderStatus;
    at: string;
    note?: string;
  }>;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ToolActivity = {
  toolCallId: string;
  toolName: string;
  input: unknown;
  output?: unknown;
  isError?: boolean;
  status: "running" | "done" | "error";
};

export type ApprovalPrompt = {
  confirmationId: string;
  stage: "awaiting_initial" | "awaiting_extra";
  restaurantName: string;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  total: number;
  userBudget: number;
  budgetExceeded: boolean;
  requiresExtraConfirmation: boolean;
  explicitMaxTotal: number | null;
  expiresAt: string;
};

export type BudgetFallbackOption = Dish & {
  restaurantName: string;
  cuisine: string;
  isOpen: boolean;
  priceOverBudget: number;
  requestedBudget: number;
};

export type BudgetFallback = {
  triggered: boolean;
  requestedBudget: number;
  preservedCuisine: string | null;
  preservedQuery: string | null;
  cheapestPrice: number;
  priceDifference: number;
  options: BudgetFallbackOption[];
  message: string;
};

export type DishFamilyOption = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  name: string;
  variant: string | null;
  price: number;
  rating: number;
  etaMinutes: number | null;
  prepMinutes: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  dietaryCheck: DietaryCheck;
};

export type DishFamilyGroup = {
  familyKey: string;
  familyName: string;
  cuisine: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  totalOptions: number;
  minPrice: number;
  maxPrice: number;
  options: DishFamilyOption[];
};

export type ChatUiMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  tools?: ToolActivity[];
  approval?: ApprovalPrompt;
  recommendedRestaurants?: RestaurantSummary[];
  recommendedDishes?: Dish[];
  dishFamilies?: DishFamilyGroup[];
  singleFamilyOnly?: boolean;
  noMatchSuggestions?: string[];
  budgetFallback?: BudgetFallback | null;
  noMatchReason?: string | null;
  error?: { code: string; message: string };
  streaming?: boolean;
};

export type ActiveConstraints = {
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  activeMaxTotal: number | null;
  activeMaxEta: number | null;
  activeMinSpice: number | null;
  activeMaxSpice: number | null;
  activeCuisine?: string | null;
  activeDishQuery?: string | null;
  activeCategory?: string | null;
  activeCity?: string | null;
};

export type ChatStateSnapshot = {
  messageCount: number;
  turnCounter: number;
  activeMaxTotal: number | null;
  activeMaxEta: number | null;
  activeAllergens: string[];
  activeMinSpice: number | null;
  activeMaxSpice: number | null;
  pendingApproval: {
    confirmationId: string;
    restaurantId: string;
    restaurantName: string;
    total: number;
    userBudget: number;
    budgetExceeded: boolean;
    requiresExtraConfirmation: boolean;
    explicitMaxTotal: number | null;
    expiresAt: string;
    stage: "awaiting_initial" | "awaiting_extra" | "approved";
  } | null;
};
