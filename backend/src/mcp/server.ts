import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PublicUser } from "../services/users.js";
import { AppError } from "../services/errors.js";
import {
  addToCart,
  cancelOrder,
  createOrderPreview,
  getCart,
  getOrderById,
  getRestaurantMenu,
  listOrders,
  placeOrder,
  removeCartItem,
  replaceCart,
  searchRestaurants,
  updateCartItemQuantity,
} from "../services/commerce.js";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  cartOutputSchema,
  getMenuInputSchema,
  getMenuOutputSchema,
  orderOutputSchema,
  placeOrderInputSchema,
  previewOrderInputSchema,
  previewOrderOutputSchema,
  searchRestaurantsInputSchema,
  searchRestaurantsOutputSchema,
  trackOrderInputSchema,
  trackOrderOutputSchema,
} from "./schemas.js";

function toJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function okResult<T extends Record<string, unknown>>(payload: T) {
  const json = toJson(payload);
  return {
    content: [{ type: "text" as const, text: JSON.stringify(json) }],
    structuredContent: json,
  };
}

function errorResult(error: unknown) {
  if (error instanceof AppError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error: error.message,
            code: error.code,
            ...(error.details !== undefined ? { details: error.details } : {}),
          }),
        },
      ],
    };
  }

  const message = error instanceof Error ? error.message : "Internal server error";
  console.error("MCP tool execution error:", message);
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          error: "Internal server error",
          code: "INTERNAL_ERROR",
        }),
      },
    ],
  };
}

async function runTool<T extends Record<string, unknown>>(fn: () => Promise<T>) {
  try {
    const result = await fn();
    return okResult(result);
  } catch (error) {
    return errorResult(error);
  }
}

export function createTwiggyMcpServer(user: PublicUser): McpServer {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search restaurants by city, cuisine, rating, price, dietary suitability, allergens, spice level, and delivery ETA. Authenticated user diet, allergen, and location preferences are enforced automatically.",
      inputSchema: searchRestaurantsInputSchema,
      outputSchema: searchRestaurantsOutputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => runTool(() => searchRestaurants(args, user))
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Retrieve a restaurant's menu (preserving original IDs such as R001 and D0001) with ETA and per-dish dietary/allergen safety annotations. Raw restaurant descriptions are never returned.",
      inputSchema: getMenuInputSchema,
      outputSchema: getMenuOutputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      const { restaurantId, ...filters } = args;
      return runTool(() => getRestaurantMenu(restaurantId, filters, user));
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Modify Cart",
      description:
        "Add a dish to the authenticated user's cart, or update quantity (action='set'), remove a dish (action='remove'), or replace the entire cart (action='replace' with items[]). Enforces closed-restaurant, diet, allergen, and positive-quantity rules using trusted database prices.",
      inputSchema: addToCartInputSchema,
      outputSchema: cartOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool(async () => {
        const action = args.action ?? "add";

        if (action === "replace") {
          if (!args.items) {
            throw new AppError(
              400,
              "VALIDATION_ERROR",
              "items[] is required when action is 'replace'"
            );
          }
          return replaceCart(user, args.items);
        }

        if (!args.dishId) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            `dishId is required when action is '${action}'`
          );
        }

        if (action === "remove") {
          return removeCartItem(user, args.dishId);
        }

        if (args.quantity === undefined) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            `quantity is required when action is '${action}'`
          );
        }

        if (action === "set") {
          try {
            return await updateCartItemQuantity(user, args.dishId, args.quantity);
          } catch (error) {
            if (error instanceof AppError && error.code === "CART_ITEM_NOT_FOUND") {
              return addToCart(user, {
                dishId: args.dishId,
                quantity: args.quantity,
                replaceCart: args.replaceCart,
              });
            }
            throw error;
          }
        }

        return addToCart(user, {
          dishId: args.dishId,
          quantity: args.quantity,
          replaceCart: args.replaceCart,
        });
      })
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View the authenticated user's cart with trusted database prices, subtotal, total, ETA, budget check, and dietary/allergen safety status.",
      inputSchema: z.object({}),
      outputSchema: cartOutputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async () => runTool(() => getCart(user))
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Validate the cart and create an expiring, single-use confirmationId for place_order. Enforces strict optional maxTotal spending limits. External MCP clients MUST obtain explicit user approval before calling place_order (and extra approval above INR 2000 or above the user's default profile budget).",
      inputSchema: previewOrderInputSchema,
      outputSchema: previewOrderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) => runTool(() => createOrderPreview(user, { maxTotal: args.maxTotal }))
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place an order directly using a valid, unexpired, single-use confirmationId from preview_order. External MCP clients MUST obtain explicit user approval before setting confirmed=true, confirmExtra=true (above INR 2000), or confirmOverBudget=true (never overrides explicit maxTotal). Re-validates live profile diet/allergens/budget, restaurant open status, and DB prices inside a transaction.",
      inputSchema: placeOrderInputSchema,
      outputSchema: orderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (args) => runTool(() => placeOrder(user, args))
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track a specific order by orderId (mode='single') or list recent order history when orderId is omitted (mode='history'). Automatically advances time-based order statuses and persists history in PostgreSQL.",
      inputSchema: trackOrderInputSchema,
      outputSchema: trackOrderOutputSchema,
      annotations: {
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (args) =>
      runTool(async () => {
        if (args.orderId) {
          const order = await getOrderById(user, args.orderId);
          return {
            mode: "single" as const,
            order,
          };
        }

        const history = await listOrders(user, {
          limit: args.limit,
          offset: args.offset,
        });
        return {
          mode: "history" as const,
          order: null,
          total: history.total,
          limit: history.limit,
          offset: history.offset,
          orders: history.orders,
        };
      })
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order belonging to the authenticated user while in PLACED, ACCEPTED, or PREPARING status.",
      inputSchema: cancelOrderInputSchema,
      outputSchema: orderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        openWorldHint: false,
      },
    },
    async (args) => runTool(() => cancelOrder(user, args.orderId, args.reason))
  );

  return server;
}
