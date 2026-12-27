import { useState, type FormEvent } from "react";
import { X, Loader2 } from "lucide-react";
import type { DietType, User } from "../types";
import { login, signup, ApiError } from "../lib/api";
import {
  DATASET_ALLERGENS,
  SUPPORTED_CITIES,
  SUPPORTED_DIETS,
  formatAllergenName,
} from "../lib/format";
import { GenieLogo } from "./GenieLogo";

type AuthModalProps = {
  initialMode?: "login" | "signup";
  onClose?: () => void;
  onSuccess: (token: string, user: User) => void;
  dismissible?: boolean;
};

export function AuthModal({
  initialMode = "login",
  onClose,
  onSuccess,
  dismissible = true,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState("500");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await login({ email, password });
        onSuccess(res.token, res.user);
      } else {
        const parsedBudget = Number(budget);
        const res = await signup({
          name,
          email,
          password,
          city,
          diet,
          allergens,
          budget: Number.isInteger(parsedBudget) && parsedBudget > 0 ? parsedBudget : 500,
          address: address.trim() ? address.trim() : null,
        });
        onSuccess(res.token, res.user);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (Array.isArray(err.details) && err.details.length > 0) {
          const first = err.details[0] as { message?: string };
          setError(first.message || err.message);
        } else {
          setError(err.message);
        }
      } else {
        setError("Authentication failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#252321]/45 p-4 backdrop-blur-xs">
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto scrollbar-thin rounded-3xl border border-[#252321]/10 bg-white p-6 shadow-2xl">
        {dismissible && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="absolute right-4 top-4 rounded-full p-1.5 text-[#252321]/50 hover:bg-[#252321]/5 hover:text-[#252321] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        )}

        <GenieLogo size={32} className="mb-3" />
        <h2 className="font-display text-2xl font-semibold text-[#252321]">
          {mode === "login" ? "Welcome back" : "Create your profile"}
        </h2>
        <p className="mt-1 text-xs text-[#252321]/60">
          {mode === "login"
            ? "Sign in to chat with Genie, manage your cart, and track orders."
            : "Set your diet, allergies, and default budget so Genie keeps every order safe."}
        </p>

        <div className="mt-4 flex rounded-xl bg-[#FFF9F2] p-1 border border-[#252321]/8">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              mode === "login"
                ? "bg-white text-[#252321] shadow-xs"
                : "text-[#252321]/55 hover:text-[#252321]"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition cursor-pointer ${
              mode === "signup"
                ? "bg-white text-[#252321] shadow-xs"
                : "text-[#252321]/55 hover:text-[#252321]"
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#252321]/80">
                Full name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32] focus:ring-2 focus:ring-[#E85D32]/15"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/80">
              Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32] focus:ring-2 focus:ring-[#E85D32]/15"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/80">
              Password
            </label>
            <input
              type="password"
              required
              minLength={mode === "signup" ? 8 : 1}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "signup" ? "At least 8 characters" : "Enter password"}
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32] focus:ring-2 focus:ring-[#E85D32]/15"
            />
          </div>

          {mode === "signup" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#252321]/80">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
                  >
                    {SUPPORTED_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#252321]/80">
                    Default budget (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    required
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#252321]/80">
                  Address (optional)
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Indiranagar, 100 Feet Road"
                  className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#252321]/80">
                  Diet preference
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {SUPPORTED_DIETS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDiet(opt.value)}
                      className={`rounded-xl border px-2 py-1.5 text-xs font-medium transition cursor-pointer ${
                        diet === opt.value
                          ? "border-[#E85D32] bg-[#E85D32] text-white"
                          : "border-[#252321]/12 bg-white text-[#252321]/75 hover:border-[#E85D32]/50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#252321]/80">
                  Allergies to avoid
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {DATASET_ALLERGENS.map((allergen) => {
                    const active = allergens.includes(allergen);
                    return (
                      <button
                        key={allergen}
                        type="button"
                        onClick={() => toggleAllergen(allergen)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize transition cursor-pointer ${
                          active
                            ? "border-[#252321] bg-[#252321] text-white"
                            : "border-[#252321]/15 bg-[#FFF9F2]/60 text-[#252321]/75 hover:border-[#252321]/35"
                        }`}
                      >
                        {formatAllergenName(allergen)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 px-3 py-2 text-xs text-[#912D20]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E85D32] py-2.5 text-sm font-semibold text-white transition hover:bg-[#D44F26] disabled:opacity-60 cursor-pointer"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "login" ? "Sign In" : "Create Account"}
          </button>
        </form>
      </div>
    </div>
  );
}
