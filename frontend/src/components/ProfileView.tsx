import { useEffect, useState, type FormEvent } from "react";
import { Check, Loader2, LogOut, UserCircle2 } from "lucide-react";
import type { DietType, User } from "../types";
import { ApiError, updateProfile } from "../lib/api";
import {
  DATASET_ALLERGENS,
  SUPPORTED_CITIES,
  SUPPORTED_DIETS,
  formatAllergenName,
} from "../lib/format";

type ProfileViewProps = {
  user: User | null;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onRequireAuth: () => void;
};

export function ProfileView({
  user,
  onUserUpdated,
  onLogout,
  onRequireAuth,
}: ProfileViewProps) {
  const [name, setName] = useState(user?.name ?? "");
  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [address, setAddress] = useState(user?.address ?? "");
  const [lat, setLat] = useState(user?.lat != null ? String(user.lat) : "");
  const [lng, setLng] = useState(user?.lng != null ? String(user.lng) : "");
  const [diet, setDiet] = useState<DietType>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budget, setBudget] = useState(String(user?.budget ?? 500));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setCity(user.city);
    setAddress(user.address ?? "");
    setLat(user.lat != null ? String(user.lat) : "");
    setLng(user.lng != null ? String(user.lng) : "");
    setDiet(user.diet);
    setAllergens(user.allergens);
    setBudget(String(user.budget));
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center justify-center px-6 py-20 text-center">
        <UserCircle2 className="mb-3 h-10 w-10 text-[#E85D32]/70" />
        <h2 className="font-display text-2xl font-semibold text-[#252321]">
          Your Taste Profile
        </h2>
        <p className="mt-1 text-sm text-[#252321]/60">
          Sign in to configure your diet, allergies, address, and default budget.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="mt-5 rounded-xl bg-[#E85D32] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D44F26] cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((item) => item !== a) : [...prev, a]
    );
    setSaved(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);

    const hasLat = lat.trim().length > 0;
    const hasLng = lng.trim().length > 0;
    if (hasLat !== hasLng) {
      setError("Please provide both latitude and longitude, or leave both empty.");
      return;
    }

    const parsedBudget = Number(budget);
    if (!Number.isInteger(parsedBudget) || parsedBudget < 1) {
      setError("Default budget must be a positive whole number.");
      return;
    }

    setSaving(true);
    try {
      const res = await updateProfile({
        name: name.trim(),
        city,
        address: address.trim() ? address.trim() : null,
        lat: hasLat ? Number(lat) : null,
        lng: hasLng ? Number(lng) : null,
        diet,
        allergens,
        budget: parsedBudget,
      });
      onUserUpdated(res.user);
      setSaved(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-6 pb-28 lg:pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#252321]">
            Profile & Preferences
          </h1>
          <p className="mt-1 text-xs text-[#252321]/60">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#252321]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#252321]/75 hover:border-[#B43D2C]/40 hover:text-[#912D20] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-5 space-y-5 rounded-3xl border border-[#252321]/8 bg-white p-6 shadow-[0_2px_12px_rgba(37,35,33,0.04)]"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/75">
              Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/75">
              City
            </label>
            <select
              value={city}
              onChange={(e) => {
                setCity(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
            >
              {SUPPORTED_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[#252321]/75">
            Delivery address (optional)
          </label>
          <input
            type="text"
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              setSaved(false);
            }}
            placeholder="Street, landmark, area"
            className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/75">
              Latitude (optional)
            </label>
            <input
              type="number"
              step="any"
              value={lat}
              onChange={(e) => {
                setLat(e.target.value);
                setSaved(false);
              }}
              placeholder="12.9716"
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/75">
              Longitude (optional)
            </label>
            <input
              type="number"
              step="any"
              value={lng}
              onChange={(e) => {
                setLng(e.target.value);
                setSaved(false);
              }}
              placeholder="77.5946"
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#252321]/75">
              Default budget (₹)
            </label>
            <input
              type="number"
              min={1}
              max={100000}
              required
              value={budget}
              onChange={(e) => {
                setBudget(e.target.value);
                setSaved(false);
              }}
              className="w-full rounded-xl border border-[#252321]/15 bg-[#FFF9F2]/40 px-3 py-2 text-sm outline-none focus:border-[#E85D32]"
            />
          </div>
        </div>

        <p className="text-[11px] text-[#252321]/50">
          When coordinates are left blank, ETA estimates use the default city center and
          are clearly labeled as estimated.
        </p>

        <div>
          <label className="mb-2 block text-xs font-medium text-[#252321]/75">
            Dietary preference
          </label>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SUPPORTED_DIETS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setDiet(opt.value);
                  setSaved(false);
                }}
                className={`rounded-xl border py-2 text-xs font-semibold transition cursor-pointer ${
                  diet === opt.value
                    ? "border-[#E85D32] bg-[#E85D32] text-white"
                    : "border-[#252321]/12 bg-[#FFF9F2]/40 text-[#252321]/75 hover:border-[#E85D32]/50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-medium text-[#252321]/75">
            Allergens strictly blocked
          </label>
          <div className="flex flex-wrap gap-2">
            {DATASET_ALLERGENS.map((a) => {
              const active = allergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium capitalize transition cursor-pointer ${
                    active
                      ? "border-[#252321] bg-[#252321] text-white"
                      : "border-[#252321]/15 bg-[#FFF9F2]/60 text-[#252321]/75 hover:border-[#252321]/35"
                  }`}
                >
                  {formatAllergenName(a)}
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-[#B43D2C]/25 bg-[#B43D2C]/8 px-3 py-2 text-xs text-[#912D20]">
            {error}
          </div>
        )}

        <div className="flex items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E85D32] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D44F26] disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Changes
          </button>
          {saved && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#49634B]">
              <Check className="h-4 w-4" />
              Preferences saved
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
