import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUp,
  ChevronUp,
  Clock,
  Flame,
  Home,
  Loader2,
  MapPin,
  Menu,
  MessageSquarePlus,
  Package,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  UserCircle2,
  X,
} from "lucide-react";
import type {
  ActiveConstraints,
  ApprovalPrompt,
  BudgetFallback,
  Cart,
  ChatUiMessage,
  Dish,
  DishFamilyGroup,
  Order,
  RestaurantSummary,
  ToolActivity,
  User,
} from "./types";
import {
  ApiError,
  addDishToCart,
  clearChatHistory,
  clearUserCart,
  fetchCart,
  fetchChatState,
  fetchProfile,
  getStoredToken,
  removeDishFromCart,
  searchRestaurants,
  setStoredToken,
  streamChatMessage,
  updateCartQuantity,
} from "./lib/api";
import {
  SUPPORTED_CITIES,
  formatAllergenName,
  formatDietLabel,
  formatInr,
  formatNoAllergenListed,
  formatSpiceLabel,
  getCuisineImage,
  getDishImage,
} from "./lib/format";
import {
  HERO_SPREAD_IMAGE,
  NEUTRAL_DISH_FALLBACK,
} from "./lib/imageMap";
import { GenieLogo } from "./components/GenieLogo";
import { AuthModal } from "./components/AuthModal";
import { RestaurantCard } from "./components/RestaurantCard";
import { RestaurantsView } from "./components/RestaurantsView";
import { MenuModal } from "./components/MenuModal";
import { CartPanel } from "./components/CartPanel";
import { OrderPreviewModal } from "./components/OrderPreviewModal";
import { OrdersView } from "./components/OrdersView";
import { ProfileView } from "./components/ProfileView";
import { ToolActivityList } from "./components/ToolActivityList";
import { ApprovalCard } from "./components/ApprovalCard";
import { MarkdownMessage } from "./components/MarkdownMessage";
import { DishFamilyCard } from "./components/DishFamilyCard";

type ActiveView = "welcome" | "chat" | "restaurants" | "orders" | "profile";

const SUGGESTED_PROMPTS = [
  "Order spicy vegetarian food under 300 rupees, no peanuts",
  "Get me a light Jain lunch within 35 minutes",
  "Top-rated South Indian restaurants open now",
  "Where is my order?",
];

const CUISINE_QUICK_PICKS = [
  { label: "South Indian", prompt: "Show me South Indian restaurants open now" },
  { label: "Biryani", prompt: "Find biryani options suitable for my profile" },
  { label: "North Indian", prompt: "Show me North Indian food suitable for my diet" },
  { label: "Chinese", prompt: "Find Chinese dishes safe for my profile" },
  { label: "Street Food", prompt: "Suggest street food snacks suitable for me" },
  { label: "Healthy", prompt: "Find healthy meals suitable for my diet" },
  { label: "Desserts", prompt: "Show me desserts suitable for my profile" },
];

// Recommendations are populated exclusively from the server's authoritative
// `recommendations` SSE event (never directly from intermediate MCP tool results).

export default function App() {
  const [view, setView] = useState<ActiveView>("welcome");
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"login" | "signup" | null>(
    null
  );
  const [pendingPromptAfterAuth, setPendingPromptAfterAuth] = useState<
    string | null
  >(null);

  const [guestCity, setGuestCity] = useState<string>("Bengaluru");
  const [curatedRestaurants, setCuratedRestaurants] = useState<RestaurantSummary[]>([]);
  const [curatedLoading, setCuratedLoading] = useState(true);
  const [curatedError, setCuratedError] = useState<string | null>(null);

  const [cart, setCart] = useState<Cart | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(
    null
  );
  const [showOrderPreview, setShowOrderPreview] = useState(false);

  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeMaxTotal, setActiveMaxTotal] = useState<number | null>(null);
  const [constraints, setConstraints] = useState<ActiveConstraints | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeCity = user?.city ?? guestCity;

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => {
      setToast((prev) => (prev === text ? null : prev));
    }, 3500);
  }, []);

  const refreshCart = useCallback(async () => {
    if (!getStoredToken()) {
      setCart(null);
      return;
    }
    setCartLoading(true);
    try {
      const data = await fetchCart();
      setCart(data);
    } catch {
      // ignore silent refresh errors
    } finally {
      setCartLoading(false);
    }
  }, []);

  // Restore auth session on mount
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    fetchProfile()
      .then((res) => {
        setUser(res.user);
        void refreshCart();
        return fetchChatState().then((s) => {
          setActiveMaxTotal(s.activeMaxTotal);
          setConstraints({
            diet: res.user.diet,
            allergens: Array.from(
              new Set([...res.user.allergens, ...(s.activeAllergens ?? [])])
            ),
            defaultBudget: res.user.budget,
            activeMaxTotal: s.activeMaxTotal,
            activeMaxEta: s.activeMaxEta ?? null,
            activeMinSpice: s.activeMinSpice ?? null,
            activeMaxSpice: s.activeMaxSpice ?? null,
          });
        });
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [refreshCart]);

  // Load curated restaurants for Welcome homepage (real API data)
  useEffect(() => {
    let cancelled = false;
    setCuratedLoading(true);
    setCuratedError(null);
    searchRestaurants({
      city: activeCity,
      openOnly: true,
      sort: "rating",
      limit: 6,
    })
      .then((res) => {
        if (!cancelled) setCuratedRestaurants(res.restaurants);
      })
      .catch((err) => {
        if (!cancelled) {
          setCuratedError(
            err instanceof ApiError
              ? err.message
              : "Could not load curated restaurants."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setCuratedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCity, user?.diet, user?.allergens]);

  useEffect(() => {
    if (view === "chat") {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, view]);

  const sendToGenie = useCallback(
    async (rawMessage: string) => {
      const text = rawMessage.trim();
      if (!text || isStreaming) return;

      if (!user) {
        setPendingPromptAfterAuth(text);
        setAuthModalMode("login");
        return;
      }

      setView("chat");
      setChatInput("");
      setIsStreaming(true);

      const userMsgId = `u-${Date.now()}`;
      const assistantMsgId = `a-${Date.now() + 1}`;

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: "user", content: text },
        {
          id: assistantMsgId,
          role: "assistant",
          content: "",
          tools: [],
          streaming: true,
        },
      ]);

      const controller = new AbortController();
      streamAbortRef.current = controller;
      let turnMaxTotal: number | null = activeMaxTotal;

      try {
        await streamChatMessage(
          text,
          (event) => {
            if (event.type === "meta") {
              const cap = event.data.activeMaxTotal;
              turnMaxTotal = typeof cap === "number" ? cap : null;
              setActiveMaxTotal(turnMaxTotal);
              if (event.data.constraints && typeof event.data.constraints === "object") {
                setConstraints(event.data.constraints as ActiveConstraints);
              }
            } else if (event.type === "text") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, content: m.content + event.data.delta }
                    : m
                )
              );
            } else if (event.type === "tool_call") {
              const activity: ToolActivity = {
                toolCallId: event.data.toolCallId,
                toolName: event.data.toolName,
                input: event.data.input,
                status: "running",
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, tools: [...(m.tools ?? []), activity] }
                    : m
                )
              );
            } else if (event.type === "tool_result") {
              if (
                !event.data.isError &&
                ["add_to_cart", "place_order", "view_cart"].includes(
                  event.data.toolName
                )
              ) {
                void refreshCart();
              }

              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantMsgId) return m;
                  const updatedTools = (m.tools ?? []).map((t) =>
                    t.toolCallId === event.data.toolCallId
                      ? {
                          ...t,
                          output: event.data.output,
                          isError: event.data.isError,
                          status: event.data.isError
                            ? ("error" as const)
                            : ("done" as const),
                        }
                      : t
                  );
                  return {
                    ...m,
                    tools: updatedTools,
                  };
                })
              );
            } else if (event.type === "recommendations") {
              const payload = event.data;
              const cap =
                typeof payload.activeMaxTotal === "number"
                  ? payload.activeMaxTotal
                  : turnMaxTotal;
              const exactRestaurants = Array.isArray(payload.exactMatches?.restaurants)
                ? (payload.exactMatches.restaurants as RestaurantSummary[]).slice(0, 4)
                : [];
              const exactDishes = (
                Array.isArray(payload.exactMatches?.dishes)
                  ? (payload.exactMatches.dishes as Dish[])
                  : []
              )
                .filter(
                  (d) =>
                    d.dietaryCheck?.compatible === true &&
                    (cap === null || d.price <= cap)
                )
                .slice(0, 6);
              const exactFamilies = (
                Array.isArray(payload.exactMatches?.dishFamilies)
                  ? (payload.exactMatches.dishFamilies as DishFamilyGroup[])
                  : []
              ).slice(0, 6);
              const suggestions = Array.isArray(payload.suggestions)
                ? payload.suggestions.filter((s): s is string => typeof s === "string").slice(0, 3)
                : [];
              const bf =
                payload.budgetFallback && typeof payload.budgetFallback === "object"
                  ? (payload.budgetFallback as unknown as BudgetFallback)
                  : null;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        recommendedRestaurants:
                          exactRestaurants.length > 0 ? exactRestaurants : undefined,
                        recommendedDishes:
                          exactDishes.length > 0 ? exactDishes : undefined,
                        dishFamilies:
                          exactFamilies.length > 0 ? exactFamilies : undefined,
                        singleFamilyOnly: Boolean(payload.singleFamilyOnly),
                        noMatchSuggestions:
                          suggestions.length > 0 ? suggestions : undefined,
                        budgetFallback: bf,
                        noMatchReason: payload.noMatchReason ?? null,
                      }
                    : m
                )
              );
            } else if (event.type === "approval_required") {
              const approval = event.data as unknown as ApprovalPrompt;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, approval } : m
                )
              );
            } else if (event.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, error: event.data, streaming: false }
                    : m
                )
              );
            } else if (event.type === "done") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: m.content || event.data.reply,
                        streaming: false,
                      }
                    : m
                )
              );
              void refreshCart();
            }
          },
          controller.signal
        );
      } catch (err) {
        if (!(err instanceof DOMException && err.name === "AbortError")) {
          const message =
            err instanceof ApiError
              ? err.message
              : "Something went wrong while chatting with Genie.";
          const code = err instanceof ApiError ? err.code : "CHAT_ERROR";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, error: { code, message }, streaming: false }
                : m
            )
          );
        }
      } finally {
        streamAbortRef.current = null;
        setIsStreaming(false);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId ? { ...m, streaming: false } : m
          )
        );
      }
    },
    [isStreaming, user, refreshCart, activeMaxTotal]
  );

  const handleAuthSuccess = (token: string, loggedInUser: User) => {
    setStoredToken(token);
    setUser(loggedInUser);
    setAuthModalMode(null);
    void refreshCart();
    if (pendingPromptAfterAuth) {
      const prompt = pendingPromptAfterAuth;
      setPendingPromptAfterAuth(null);
      window.setTimeout(() => void sendToGenie(prompt), 50);
    } else {
      showToast(`Welcome, ${loggedInUser.name}!`);
    }
  };

  const handleLogout = () => {
    streamAbortRef.current?.abort();
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setMessages([]);
    setActiveMaxTotal(null);
    setConstraints(null);
    setView("welcome");
    setMobileNavOpen(false);
    setMobileCartOpen(false);
    showToast("Signed out.");
  };

  const handleNewChat = async () => {
    streamAbortRef.current?.abort();
    setMessages([]);
    setActiveMaxTotal(null);
    setConstraints(
      user
        ? {
            diet: user.diet,
            allergens: user.allergens,
            defaultBudget: user.budget,
            activeMaxTotal: null,
            activeMaxEta: null,
            activeMinSpice: null,
            activeMaxSpice: null,
          }
        : null
    );
    setView("chat");
    setMobileNavOpen(false);
    if (user) {
      await clearChatHistory().catch(() => {});
    }
  };

  const handleQuickAddDish = async (dish: Dish) => {
    if (!user) {
      setAuthModalMode("login");
      return;
    }
    setBusyDishId(dish.id);
    try {
      const updated = await addDishToCart({ dishId: dish.id, quantity: 1 });
      setCart(updated);
      showToast(`Added ${dish.name} to cart.`);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "DIFFERENT_RESTAURANT" ||
          (err.status === 409 && /already contains items|replaceCart/i.test(err.message)))
      ) {
        const currentRest = cart?.restaurant?.name ?? "another restaurant";
        const ok = window.confirm(
          `Your cart currently has items from ${currentRest}. Replace it with ${dish.name}${dish.restaurantName ? ` from ${dish.restaurantName}` : ""}?`
        );
        if (ok) {
          try {
            const replaced = await addDishToCart({
              dishId: dish.id,
              quantity: 1,
              replaceCart: true,
            });
            setCart(replaced);
            showToast(`Cart updated with ${dish.name}.`);
          } catch (replaceErr) {
            showToast(
              replaceErr instanceof ApiError
                ? replaceErr.message
                : "Could not replace cart."
            );
          }
        }
      } else {
        showToast(
          err instanceof ApiError ? err.message : "Could not add dish to cart."
        );
      }
    } finally {
      setBusyDishId(null);
    }
  };

  const handleCartUpdateQty = async (dishId: string, quantity: number) => {
    setBusyDishId(dishId);
    try {
      const updated = await updateCartQuantity(dishId, quantity);
      setCart(updated);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not update cart.");
    } finally {
      setBusyDishId(null);
    }
  };

  const handleCartRemove = async (dishId: string) => {
    setBusyDishId(dishId);
    try {
      const updated = await removeDishFromCart(dishId);
      setCart(updated);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not remove item.");
    } finally {
      setBusyDishId(null);
    }
  };

  const handleCartClear = async () => {
    try {
      const updated = await clearUserCart();
      setCart(updated);
      showToast("Cart cleared.");
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not clear cart.");
    }
  };

  const handleOrderPlaced = (order: Order) => {
    setShowOrderPreview(false);
    setMobileCartOpen(false);
    void refreshCart();
    setView("orders");
    showToast(`Order ${order.id.slice(0, 8)} placed!`);
  };

  const handlePromptForm = (e: FormEvent) => {
    e.preventDefault();
    void sendToGenie(chatInput);
  };

  const navItems: Array<{ id: ActiveView; label: string; icon: typeof Home }> = [
    { id: "welcome", label: "Home", icon: Home },
    { id: "chat", label: "Genie Chat", icon: Sparkles },
    { id: "restaurants", label: "Restaurants", icon: Store },
    { id: "orders", label: "Orders", icon: Package },
    { id: "profile", label: "Profile", icon: UserCircle2 },
  ];

  // WELCOME HOMEPAGE
  if (view === "welcome") {
    return (
      <div className="min-h-screen bg-[#FFF9F2] text-[#252321]">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-[#EFE4D6] bg-[#FFF9F2]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
            <GenieLogo size={32} />

            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden sm:inline-flex items-center gap-1 rounded-full border border-[#EFE4D6] bg-white px-3 py-1.5 text-xs shadow-warm-sm">
                <MapPin className="h-3.5 w-3.5 text-[#E85D32]" />
                {user ? (
                  <span className="font-medium text-[#252321]">{user.city}</span>
                ) : (
                  <select
                    value={guestCity}
                    onChange={(e) => setGuestCity(e.target.value)}
                    aria-label="Choose city"
                    className="bg-transparent font-medium text-[#252321] outline-none cursor-pointer"
                  >
                    {SUPPORTED_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="button"
                onClick={() => setView("restaurants")}
                className="hidden sm:inline-flex rounded-full px-3 py-1.5 text-xs font-medium text-[#6B6259] hover:bg-[#FBF1E4] hover:text-[#252321] transition cursor-pointer"
              >
                Explore
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => setView("chat")}
                  className="rounded-full bg-[#E85D32] px-4 py-2 text-xs font-semibold text-white shadow-warm-sm hover:bg-[#D44F26] transition cursor-pointer"
                >
                  Open Workspace
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!authChecked}
                  onClick={() => setAuthModalMode("login")}
                  className="rounded-full bg-[#E85D32] px-4 py-2 text-xs font-semibold text-white shadow-warm-sm hover:bg-[#D44F26] transition cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Editorial Split Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 lg:pt-12">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-6 text-left">
              <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-[#819B83]/35 bg-white px-3.5 py-1 text-[11px] font-medium text-[#3F5741] shadow-warm-sm">
                <ShieldCheck className="h-3.5 w-3.5 text-[#819B83]" />
                Tailored to your diet, allergies &amp; budget
              </div>

              <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-[#252321] sm:text-5xl xl:text-[58px]">
                Good food, just a{" "}
                <span className="italic text-[#E85D32]">conversation</span> away.
              </h1>

              <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#6B6259] sm:text-[15px]">
                Tell Genie what you&apos;re craving in English or Hinglish. It checks
                live menus, enforces your allergies and spending cap, and asks before
                placing every order.
              </p>

              {/* Main AI prompt box */}
              <form
                onSubmit={handlePromptForm}
                className="mt-6 flex items-center gap-2 rounded-2xl border border-[#EFE4D6] bg-white p-1.5 shadow-warm-lg focus-within:border-[#E85D32]/50 focus-within:ring-4 focus-within:ring-[#E85D32]/10"
              >
                <Sparkles className="ml-2.5 h-5 w-5 shrink-0 text-[#E85D32]" />
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Spicy veg dinner under ₹300, no peanuts…"
                  className="flex-1 bg-transparent py-2.5 text-sm text-[#252321] placeholder:text-[#6B6259]/55 outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim()}
                  aria-label="Send message to Genie"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E85D32] text-white transition hover:bg-[#D44F26] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="h-5 w-5" />
                </button>
              </form>

              {/* Interactive suggested prompts */}
              <div className="mt-4 flex flex-wrap gap-2">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendToGenie(prompt)}
                    className="rounded-full border border-[#EFE4D6] bg-white px-3 py-1.5 text-[11px] font-medium text-[#252321]/80 shadow-warm-sm transition hover:border-[#E85D32]/40 hover:bg-[#FDECE3]/60 hover:text-[#C8461E] cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>

            {/* Large Editorial Hero Photography */}
            <div className="lg:col-span-6">
              <div className="relative overflow-hidden rounded-[28px] border border-[#EFE4D6] bg-[#FBF1E4] shadow-warm-lg">
                <img
                  src={HERO_SPREAD_IMAGE}
                  alt="Vegetarian Indian thali spread"
                  className="h-64 w-full object-cover sm:h-80 lg:h-[400px]"
                />
                <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#252321] shadow-warm-md backdrop-blur-sm">
                  <span className="h-2 w-2 rounded-full bg-[#819B83]" />
                  Open in {activeCity}
                </div>
              </div>
            </div>
          </div>

          {/* Quick cuisine visual strip */}
          <div className="mt-10 flex gap-3 overflow-x-auto pb-2 scrollbar-thin">
            {CUISINE_QUICK_PICKS.map((pick) => (
              <button
                key={pick.label}
                type="button"
                onClick={() => void sendToGenie(pick.prompt)}
                className="group flex shrink-0 items-center gap-2.5 rounded-2xl border border-[#EFE4D6] bg-white p-1.5 pr-3.5 shadow-warm-sm transition hover:border-[#E85D32]/35 hover:bg-[#FDECE3]/40 cursor-pointer"
              >
                <img
                  src={getCuisineImage(pick.label, user?.diet ?? "veg")}
                  alt={`${pick.label} dish`}
                  className="h-10 w-10 rounded-xl object-cover"
                  loading="lazy"
                />
                <span className="text-xs font-semibold text-[#252321] group-hover:text-[#E85D32]">
                  {pick.label}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Curated live restaurants */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#252321]">
                Open now in {activeCity}
              </h2>
              <p className="mt-0.5 text-xs text-[#6B6259]">
                Food images are for representation purposes only.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView("restaurants")}
              className="text-xs font-semibold text-[#E85D32] hover:underline cursor-pointer"
            >
              Browse all →
            </button>
          </div>

          {curatedLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-2xl border border-[#252321]/6 bg-white"
                />
              ))}
            </div>
          ) : curatedError ? (
            <div className="rounded-2xl border border-[#B43D2C]/20 bg-white p-6 text-center text-sm text-[#912D20]">
              {curatedError}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {curatedRestaurants.map((r) => (
                <RestaurantCard
                  key={r.id}
                  restaurant={r}
                  userDiet={user?.diet ?? null}
                  onSelectMenu={(id) => setSelectedRestaurantId(id)}
                />
              ))}
            </div>
          )}
        </section>

        {selectedRestaurantId && (
          <MenuModal
            restaurantId={selectedRestaurantId}
            user={user}
            onClose={() => setSelectedRestaurantId(null)}
            onCartUpdated={(updated) => {
              setCart(updated);
              showToast("Added to live cart.");
            }}
            onRequireAuth={() => setAuthModalMode("login")}
          />
        )}

        {authModalMode && (
          <AuthModal
            initialMode={authModalMode}
            onClose={() => setAuthModalMode(null)}
            onSuccess={handleAuthSuccess}
          />
        )}

        {toast && (
          <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#252321] px-4 py-2 text-xs font-medium text-white shadow-lg">
            {toast}
          </div>
        )}
      </div>
    );
  }

  // THREE-COLUMN AI WORKSPACE (Desktop) + RESPONSIVE MOBILE
  return (
    <div className="flex h-screen overflow-hidden bg-[#FFF9F2] text-[#252321]">
      {/* Left Desktop Sidebar */}
      <aside className="hidden lg:flex w-56 shrink-0 flex-col border-r border-[#EFE4D6] bg-white">
        <div className="flex items-center justify-between px-4 py-4">
          <button
            type="button"
            onClick={() => setView("welcome")}
            className="cursor-pointer"
          >
            <GenieLogo size={30} />
          </button>
        </div>

        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => void handleNewChat()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E85D32]/25 bg-[#FDECE3]/65 py-2 text-xs font-semibold text-[#C8461E] transition hover:bg-[#E85D32] hover:text-white cursor-pointer"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-[#FDECE3] text-[#E85D32]"
                    : "text-[#6B6259] hover:bg-[#FFF9F2] hover:text-[#252321]"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#EFE4D6] p-3">
          {user ? (
            <div className="rounded-2xl bg-[#FFF9F2] p-3 border border-[#EFE4D6]">
              <p className="truncate text-xs font-semibold text-[#252321]">
                {user.name}
              </p>
              <p className="truncate text-[10px] text-[#6B6259]">
                {user.city} · {formatDietLabel(user.diet)} · {formatInr(user.budget)}
              </p>
              {user.allergens.length > 0 && (
                <p className="mt-1 text-[10px] font-medium text-[#8A3B1B]">
                  Avoid: {user.allergens.map(formatAllergenName).join(", ")}
                </p>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 text-[11px] font-medium text-[#6B6259] hover:text-[#B43D2C] cursor-pointer"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalMode("login")}
              className="w-full rounded-xl bg-[#E85D32] py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Nav Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#252321]/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white p-4 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <GenieLogo size={28} />
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation"
                className="p-1 text-[#252321]/60 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => void handleNewChat()}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#E85D32]/30 bg-[#FFF9F2] py-2 text-xs font-semibold text-[#E85D32] cursor-pointer"
            >
              <MessageSquarePlus className="h-4 w-4" />
              New Chat
            </button>
            <nav className="flex-1 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setView(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold cursor-pointer ${
                      active
                        ? "bg-[#E85D32]/10 text-[#E85D32]"
                        : "text-[#252321]/75"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
            {user && (
              <button
                type="button"
                onClick={handleLogout}
                className="mt-4 rounded-xl border border-[#252321]/12 py-2 text-xs font-semibold text-[#252321]/75 cursor-pointer"
              >
                Sign out ({user.name})
              </button>
            )}
          </aside>
        </div>
      )}

      {/* Center Content Column */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Mobile header */}
        <header className="flex lg:hidden items-center justify-between border-b border-[#252321]/8 bg-white px-4 py-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-1.5 text-[#252321]/75 hover:bg-[#FFF9F2] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <GenieLogo size={26} />
          </div>
          {user ? (
            <button
              type="button"
              onClick={() => setView("profile")}
              className="rounded-full bg-[#FFF9F2] border border-[#252321]/10 px-2.5 py-1 text-[11px] font-medium text-[#252321]"
            >
              {user.city} · {formatDietLabel(user.diet)}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalMode("login")}
              className="rounded-full bg-[#E85D32] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
            >
              Sign In
            </button>
          )}
        </header>

        {/* Central View Switch */}
        {view === "chat" ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* Sub-header + Active Safety Constraints Bar */}
            <div className="border-b border-[#252321]/8 bg-white/90 px-4 py-2.5 sm:px-6">
              <div className="hidden lg:flex items-center justify-between mb-1.5">
                <div>
                  <h1 className="font-display text-lg font-semibold text-[#252321]">
                    Genie Food Concierge
                  </h1>
                  <p className="text-[11px] text-[#6B6259]">
                    Personalized to your diet, allergies &amp; budget
                  </p>
                </div>
              </div>
              {user && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#819B83]/20 px-2.5 py-0.5 font-semibold text-[#3F5741]">
                    <ShieldCheck className="h-3 w-3" />
                    Diet: {formatDietLabel(constraints?.diet ?? user.diet)}
                  </span>
                  {(constraints?.allergens ?? user.allergens).length > 0 && (
                    <span className="rounded-full bg-[#FFF4EC] border border-[#E85D32]/25 px-2.5 py-0.5 font-semibold text-[#8A3B1B]">
                      Exclude: {(constraints?.allergens ?? user.allergens).map(formatAllergenName).join(", ")}
                    </span>
                  )}
                  <span className="rounded-full bg-[#FFF9F2] border border-[#252321]/10 px-2.5 py-0.5 font-medium text-[#252321]/75">
                    Default budget: {formatInr(user.budget)}
                  </span>
                  {activeMaxTotal !== null && (
                    <span className="rounded-full bg-[#E85D32]/12 border border-[#E85D32]/30 px-2.5 py-0.5 font-semibold text-[#B53D19]">
                      Strict cap: {formatInr(activeMaxTotal)}
                    </span>
                  )}
                  {constraints?.activeCuisine && (
                    <span className="rounded-full bg-[#FFF9F2] border border-[#252321]/15 px-2.5 py-0.5 font-semibold text-[#252321]">
                      Cuisine: {constraints.activeCuisine}
                    </span>
                  )}
                  {constraints?.activeMaxEta !== null && constraints?.activeMaxEta !== undefined && (
                    <span className="rounded-full bg-[#FFF9F2] border border-[#252321]/10 px-2.5 py-0.5 font-medium text-[#252321]/75">
                      ETA ≤ {constraints.activeMaxEta}m
                    </span>
                  )}
                  {(constraints?.activeMinSpice != null || constraints?.activeMaxSpice != null) && (
                    <span className="rounded-full bg-[#FFF9F2] border border-[#252321]/10 px-2.5 py-0.5 font-medium text-[#252321]/75">
                      Spice: {constraints.activeMinSpice != null ? `≥ ${constraints.activeMinSpice}` : `≤ ${constraints.activeMaxSpice}`}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Messages scroll area */}
            <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-5 sm:px-6">
              <div className="mx-auto max-w-3xl space-y-5 pb-4">
                {messages.length === 0 ? (
                  <div className="rounded-3xl border border-[#252321]/8 bg-white p-6 text-center shadow-xs">
                    <Sparkles className="mx-auto mb-2.5 h-6 w-6 text-[#E85D32]" />
                    <h2 className="font-display text-xl font-semibold text-[#252321]">
                      What are you craving?
                    </h2>
                    <p className="mt-1 text-xs text-[#252321]/60">
                      Try asking in English or Hinglish. Genie enforces your diet,
                      allergies, and budget automatically.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {SUGGESTED_PROMPTS.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => void sendToGenie(p)}
                          className="rounded-full border border-[#252321]/10 bg-[#FFF9F2] px-3 py-1.5 text-xs font-medium text-[#252321]/75 hover:border-[#E85D32]/40 hover:text-[#E85D32] cursor-pointer"
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${
                        msg.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      {msg.role === "user" ? (
                        <div className="max-w-[82%] rounded-2xl rounded-br-sm border border-[#E85D32]/15 bg-[#FDECE3] px-4 py-2.5 text-sm font-medium text-[#252321] shadow-warm-sm">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="w-full max-w-[96%] rounded-2xl rounded-bl-sm border border-[#EFE4D6] bg-white p-4 shadow-warm-sm">
                          {msg.tools && msg.tools.length > 0 && (
                            <ToolActivityList tools={msg.tools} />
                          )}

                          {msg.error && (
                            <div className="mb-2 rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 px-3 py-2 text-xs text-[#912D20]">
                              <strong>{msg.error.code}:</strong> {msg.error.message}
                            </div>
                          )}

                          {msg.content ? (
                            <MarkdownMessage content={msg.content} />
                          ) : msg.streaming ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#252321]/50 animate-pulse-soft">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E85D32]" />
                              Thinking…
                            </span>
                          ) : null}

                          {/* Restaurant cards only when no dish/family cards are returned */}
                          {(!msg.dishFamilies || msg.dishFamilies.length === 0) &&
                            (!msg.recommendedDishes ||
                              msg.recommendedDishes.length === 0) &&
                            msg.recommendedRestaurants &&
                            msg.recommendedRestaurants.length > 0 && (
                              <div className="mt-3 pt-3 border-t border-[#252321]/8">
                                <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#49634B]">
                                  Matching Restaurants
                                </p>
                                <div className="grid gap-3 sm:grid-cols-2">
                                  {msg.recommendedRestaurants.map((r) => (
                                    <RestaurantCard
                                      key={r.id}
                                      restaurant={r}
                                      compact
                                      userDiet={user?.diet ?? null}
                                      onSelectMenu={(id) =>
                                        setSelectedRestaurantId(id)
                                      }
                                    />
                                  ))}
                                </div>
                              </div>
                            )}

                          {/* Compact grouped dish-family cards (one photo, expandable variants/restaurants) */}
                          {msg.dishFamilies && msg.dishFamilies.length > 0 ? (
                            <div className="mt-3 pt-3 border-t border-[#EFE4D6]">
                              {msg.singleFamilyOnly && (
                                <p className="mb-2 text-[11px] font-medium text-[#6B6259]">
                                  Only one type of dish currently matches your preferences — here are the available options.
                                </p>
                              )}
                              <div
                                className={`grid gap-3 ${
                                  msg.dishFamilies.length === 1
                                    ? "grid-cols-1"
                                    : "sm:grid-cols-2"
                                }`}
                              >
                                {msg.dishFamilies.map((family) => (
                                  <DishFamilyCard
                                    key={family.familyKey}
                                    family={family}
                                    singleFamilyOnly={Boolean(msg.singleFamilyOnly)}
                                    hideCuisine={Boolean(constraints?.activeCuisine)}
                                    restrictedAllergens={
                                      constraints?.allergens ?? user?.allergens ?? []
                                    }
                                    cart={cart}
                                    busyDishId={busyDishId}
                                    disabled={isStreaming}
                                    onAddDish={(dish) => void handleQuickAddDish(dish)}
                                  />
                                ))}
                              </div>
                            </div>
                          ) : msg.recommendedDishes &&
                            msg.recommendedDishes.length > 0 ? (
                              <div className="mt-3 pt-3 border-t border-[#EFE4D6]">
                                <div className="grid gap-3 sm:grid-cols-2">
                                  {msg.recommendedDishes.map((dish) => {
                                    const restricted =
                                      constraints?.allergens ?? user?.allergens ?? [];
                                    const notListedNotes = restricted
                                      .filter((a) => !dish.allergens.includes(a))
                                      .slice(0, 2)
                                      .map((a) => formatNoAllergenListed(a));
                                    const inCartQty =
                                      cart?.items.find((it) => it.dishId === dish.id)
                                        ?.quantity ?? 0;
                                    const isBusy = busyDishId === dish.id;
                                    const isJainSpecial = dish.jainFriendly;

                                    return (
                                      <div
                                        key={dish.id}
                                        className="flex flex-col overflow-hidden rounded-2xl border border-[#EFE4D6] bg-[#FFFDF9] text-xs transition hover:border-[#E85D32]/35 hover:shadow-warm-sm"
                                      >
                                        <div className="relative aspect-[16/10] w-full bg-[#FBF1E4]">
                                          <img
                                            src={getDishImage(
                                              dish.name,
                                              dish.vegType
                                            )}
                                            alt={dish.name}
                                            onError={(e) => {
                                              e.currentTarget.src =
                                                NEUTRAL_DISH_FALLBACK;
                                            }}
                                            className="h-full w-full object-cover"
                                            loading="lazy"
                                          />
                                          {(dish.familyOptionCount ?? 0) > 1 && (
                                            <span className="absolute left-2.5 top-2.5 rounded-full bg-[#252321]/75 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                                              {dish.familyOptionCount} options
                                            </span>
                                          )}
                                          <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-0.5 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#252321] shadow-xs">
                                            <Star className="h-2.5 w-2.5 fill-[#E85D32] text-[#E85D32]" />
                                            {dish.rating.toFixed(1)}
                                          </span>
                                        </div>

                                        <div className="flex flex-1 flex-col p-3">
                                          <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                              <p className="truncate text-[13px] font-semibold text-[#252321]">
                                                {dish.name}
                                              </p>
                                              {dish.restaurantName && (
                                                <p className="mt-0.5 truncate text-[11px] text-[#6B6259]">
                                                  {dish.restaurantName}
                                                  {dish.cuisine && !constraints?.activeCuisine
                                                    ? ` · ${dish.cuisine}`
                                                    : ""}
                                                </p>
                                              )}
                                            </div>
                                            <span className="shrink-0 text-[13px] font-bold text-[#252321]">
                                              {formatInr(dish.price)}
                                            </span>
                                          </div>

                                          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-[#6B6259]">
                                            {dish.etaMinutes != null && (
                                              <span className="inline-flex items-center gap-1">
                                                <Clock className="h-3 w-3 text-[#819B83]" />
                                                {dish.etaMinutes} min
                                              </span>
                                            )}
                                            {isJainSpecial && (
                                              <span className="rounded-full bg-[#819B83]/18 px-2 py-0.5 font-medium text-[#3F5741]">
                                                Jain
                                              </span>
                                            )}
                                            {dish.spiceLevel >= 3 && (
                                              <span className="inline-flex items-center gap-0.5 text-[#C8461E]">
                                                <Flame className="h-2.5 w-2.5" />
                                                {formatSpiceLabel(dish.spiceLevel)}
                                              </span>
                                            )}
                                          </div>

                                          {(dish.allergens.length > 0 || notListedNotes.length > 0) && (
                                            <p
                                              className={`mt-1.5 text-[10px] ${
                                                dish.allergens.length > 0
                                                  ? "font-medium text-[#8A3B1B]"
                                                  : "text-[#49634B]"
                                              }`}
                                            >
                                              {dish.allergens.length > 0
                                                ? `Contains: ${dish.allergens.map(formatAllergenName).join(", ")}`
                                                : notListedNotes.join(" · ")}
                                            </p>
                                          )}

                                          <div className="mt-auto pt-2.5">
                                            <button
                                              type="button"
                                              disabled={isBusy || isStreaming}
                                              onClick={() => void handleQuickAddDish(dish)}
                                              className={`flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-semibold transition cursor-pointer disabled:opacity-60 ${
                                                inCartQty > 0
                                                  ? "border border-[#819B83] bg-[#819B83]/15 text-[#3F5741] hover:bg-[#819B83]/25"
                                                  : "bg-[#E85D32] text-white hover:bg-[#D14D24]"
                                              }`}
                                            >
                                              {isBusy ? (
                                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                              ) : (
                                                <Plus className="h-3.5 w-3.5" />
                                              )}
                                              {inCartQty > 0
                                                ? `In Cart (${inCartQty}) · Add Another`
                                                : "Add to Cart"}
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}

                          {/* Clickable follow-up suggestions on empty-result turns */}
                          {msg.noMatchSuggestions &&
                            msg.noMatchSuggestions.length > 0 &&
                            !msg.budgetFallback && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {msg.noMatchSuggestions.map((suggestion) => (
                                  <button
                                    key={suggestion}
                                    type="button"
                                    disabled={isStreaming}
                                    onClick={() => void sendToGenie(suggestion)}
                                    className="rounded-full border border-[#E85D32]/30 bg-[#FFF4EC] px-3 py-1.5 text-[11px] font-semibold text-[#C8461E] transition hover:bg-[#E85D32] hover:text-white disabled:opacity-50 cursor-pointer"
                                  >
                                    {suggestion}
                                  </button>
                                ))}
                              </div>
                            )}

                          {/* Stage B: Informational over-budget same-cuisine options (NOT added to cart) */}
                          {msg.budgetFallback &&
                            msg.budgetFallback.options.length > 0 && (
                              <div className="mt-3 rounded-xl border border-[#D9822B]/30 bg-[#FFF8EE] p-3">
                                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9A5513]">
                                    Closest {msg.budgetFallback.preservedCuisine ?? "Matching"} Options Over {formatInr(msg.budgetFallback.requestedBudget)} (Informational Only)
                                  </p>
                                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#9A5513] border border-[#D9822B]/25">
                                    Not added to cart
                                  </span>
                                </div>
                                <div className="grid gap-2.5 sm:grid-cols-2">
                                  {msg.budgetFallback.options.map((dish) => (
                                    <div
                                      key={dish.id}
                                      className="overflow-hidden rounded-xl border border-[#D9822B]/20 bg-white text-xs"
                                    >
                                      <div className="relative aspect-[4/3] w-full bg-[#FBF1E4]">
                                        <img
                                          src={getDishImage(dish.name, dish.vegType)}
                                          alt={dish.name}
                                          onError={(e) => {
                                            e.currentTarget.src = NEUTRAL_DISH_FALLBACK;
                                          }}
                                          className="h-full w-full object-cover"
                                          loading="lazy"
                                        />
                                        <span className="absolute right-2 top-2 rounded-full bg-[#9A5513] px-2 py-0.5 text-[10px] font-semibold text-white">
                                          +{formatInr(dish.priceOverBudget)} over budget
                                        </span>
                                      </div>
                                      <div className="p-2.5">
                                        <div className="flex items-start justify-between gap-2">
                                          <div>
                                            <p className="font-semibold text-[#252321]">
                                              {dish.name}
                                            </p>
                                            <p className="text-[10px] text-[#252321]/60">
                                              {dish.restaurantName} · {dish.cuisine}
                                            </p>
                                          </div>
                                          <span className="font-semibold text-[#252321]">
                                            {formatInr(dish.price)}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isStreaming}
                                    onClick={() =>
                                      void sendToGenie(
                                        `Yes, increase my budget to ${msg.budgetFallback!.cheapestPrice}`
                                      )
                                    }
                                    className="rounded-lg bg-[#E85D32] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#D14D24] disabled:opacity-50 cursor-pointer"
                                  >
                                    Increase budget to {formatInr(msg.budgetFallback.cheapestPrice)}
                                  </button>
                                  <span className="text-[10px] text-[#6B6259]">
                                    Other cuisines are not shown unless you ask.
                                  </span>
                                </div>
                              </div>
                            )}

                          {msg.approval && (
                            <ApprovalCard
                              approval={msg.approval}
                              disabled={isStreaming}
                              onRespond={(reply) => void sendToGenie(reply)}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </div>
            </div>

            {/* Sticky mobile cart bar above chat input */}
            {cart && cart.items.length > 0 && (
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="flex lg:hidden items-center justify-between bg-[#252321] px-4 py-2.5 text-xs text-white cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  <ShoppingBag className="h-4 w-4 text-[#E85D32]" />
                  {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"} ·{" "}
                  {formatInr(cart.total)}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#FFF9F2]/90">
                  View Cart
                  <ChevronUp className="h-4 w-4" />
                </span>
              </button>
            )}

            {/* Persistent Chat Input */}
            <div className="border-t border-[#EFE4D6] bg-white px-4 py-3 sm:px-6">
              <form
                onSubmit={handlePromptForm}
                className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-[#EFE4D6] bg-[#FFF9F2] p-1.5 shadow-warm-sm focus-within:border-[#E85D32]/50 focus-within:bg-white focus-within:ring-2 focus-within:ring-[#E85D32]/12"
              >
                <input
                  type="text"
                  value={chatInput}
                  disabled={isStreaming}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask Genie in English or Hinglish… (e.g. 'Make it two')"
                  className="flex-1 bg-transparent px-3 py-2 text-sm text-[#252321] placeholder:text-[#252321]/45 outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || isStreaming}
                  aria-label="Send message"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E85D32] text-white transition hover:bg-[#D44F26] disabled:opacity-40 cursor-pointer"
                >
                  {isStreaming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowUp className="h-4 w-4" />
                  )}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto scrollbar-thin">
            {view === "restaurants" && (
              <RestaurantsView
                user={user}
                defaultCity={activeCity}
                onSelectMenu={(id) => setSelectedRestaurantId(id)}
              />
            )}
            {view === "orders" && (
              <OrdersView
                isAuthenticated={Boolean(user)}
                onRequireAuth={() => setAuthModalMode("login")}
              />
            )}
            {view === "profile" && (
              <ProfileView
                user={user}
                onUserUpdated={(updated) => {
                  setUser(updated);
                  void refreshCart();
                }}
                onLogout={handleLogout}
                onRequireAuth={() => setAuthModalMode("login")}
              />
            )}

            {/* Mobile sticky cart bar on browse/orders/profile */}
            {cart && cart.items.length > 0 && (
              <div className="fixed inset-x-0 bottom-0 z-30 p-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileCartOpen(true)}
                  className="flex w-full items-center justify-between rounded-2xl bg-[#252321] px-4 py-3 text-xs text-white shadow-xl cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 font-semibold">
                    <ShoppingBag className="h-4 w-4 text-[#E85D32]" />
                    {cart.itemCount} item{cart.itemCount === 1 ? "" : "s"} ·{" "}
                    {formatInr(cart.total)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    Open Cart
                    <ChevronUp className="h-4 w-4" />
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Right Desktop Live Cart */}
      <aside className="hidden lg:flex w-[320px] xl:w-[350px] shrink-0 flex-col border-l border-[#EFE4D6] bg-white">
        <CartPanel
          cart={cart}
          loading={cartLoading}
          busyDishId={busyDishId}
          activeMaxTotal={activeMaxTotal}
          isAuthenticated={Boolean(user)}
          onSignIn={() => setAuthModalMode("login")}
          onUpdateQty={handleCartUpdateQty}
          onRemove={handleCartRemove}
          onClear={handleCartClear}
          onReviewOrder={() => setShowOrderPreview(true)}
          onOpenMenu={(id) => setSelectedRestaurantId(id)}
        />
      </aside>

      {/* Mobile Expandable Cart Bottom Sheet */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
          <div
            className="fixed inset-0 bg-[#252321]/45"
            onClick={() => setMobileCartOpen(false)}
          />
          <div className="relative z-10 flex max-h-[82vh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl">
            <div className="flex justify-center pt-2.5">
              <div className="h-1 w-10 rounded-full bg-[#252321]/15" />
            </div>
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              aria-label="Close cart sheet"
              className="absolute right-3 top-3 rounded-full p-1.5 text-[#252321]/50 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="min-h-0 flex-1 overflow-hidden">
              <CartPanel
                cart={cart}
                loading={cartLoading}
                busyDishId={busyDishId}
                activeMaxTotal={activeMaxTotal}
                isAuthenticated={Boolean(user)}
                onSignIn={() => {
                  setMobileCartOpen(false);
                  setAuthModalMode("login");
                }}
                onUpdateQty={handleCartUpdateQty}
                onRemove={handleCartRemove}
                onClear={handleCartClear}
                onReviewOrder={() => {
                  setMobileCartOpen(false);
                  setShowOrderPreview(true);
                }}
                onOpenMenu={(id) => {
                  setMobileCartOpen(false);
                  setSelectedRestaurantId(id);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {selectedRestaurantId && (
        <MenuModal
          restaurantId={selectedRestaurantId}
          user={user}
          onClose={() => setSelectedRestaurantId(null)}
          onCartUpdated={(updated) => {
            setCart(updated);
            showToast("Cart updated.");
          }}
          onRequireAuth={() => setAuthModalMode("login")}
        />
      )}

      {showOrderPreview && (
        <OrderPreviewModal
          initialMaxTotal={activeMaxTotal}
          onClose={() => setShowOrderPreview(false)}
          onOrderPlaced={handleOrderPlaced}
        />
      )}

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          onClose={() => setAuthModalMode(null)}
          onSuccess={handleAuthSuccess}
        />
      )}

      {toast && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#252321] px-4 py-2 text-xs font-medium text-white shadow-lg lg:bottom-5">
          {toast}
        </div>
      )}
    </div>
  );
}
