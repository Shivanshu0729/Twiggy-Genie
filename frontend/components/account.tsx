import { useState } from "react";
import { locate } from "@/lib/position";
import { LogOut, Trash2, LocateFixed } from "lucide-react";
import {
  api,
  type Profile,
  allergens,
  cities,
  diets,
  title,
  type Memory,
  money,
} from "@/lib/types";
import { Button } from "./ui/button";

type Mode = "register" | "login" | "settings";
type Props = {
  profile: Profile;
  mode: Mode;
  change: (s: Mode) => void;
  save: (p: Profile) => void;
  logout: () => void;
  memory?: Memory;
  forget: () => void;
};
export function Account({
  profile,
  mode,
  change,
  save,
  logout,
  memory,
  forget,
}: Props) {
  const [email, setEmail] = useState(profile.email || "");
  const [password, setPass] = useState("");
  const [p, setP] = useState(profile);
  const [error, setError] = useState("");
  const [locating, setLocating] = useState(false);
  async function pin() {
    setLocating(true);
    setError("");
    try {
      const { latitude, longitude } = await locate();
      setP((profile) => ({ ...profile, lat: latitude, lng: longitude }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { name, address, city, budget, diet, allergens, lat, lng } = p;
    const fields = { name, address, city, budget, diet, allergens, lat, lng };
    try {
      save(
        await api<Profile>(
          mode === "settings" ? "profile" : mode,
          mode === "settings"
            ? {
                profile: fields,
                email: email || null,
                password: password || null,
              }
            : mode === "register"
              ? { profile: fields, email, password }
              : { email, password },
          mode === "settings" ? "PUT" : "POST",
        ),
      );
    } catch (ex) {
      setError((ex as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const needEmail = mode !== "settings" || !profile.guest;
  return (
    <form onSubmit={submit} className="account">
      {mode !== "login" && (
        <label>
          Name
          <input
            autoComplete="name"
            required={mode === "register"}
            value={p.name}
            maxLength={70}
            onChange={(e) => setP({ ...p, name: e.target.value })}
          />
        </label>
      )}
      {needEmail && (
        <label>
          Email
          <input
            autoComplete="email"
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
      )}
      {(mode !== "settings" || (needEmail && email !== profile.email)) && (
        <label>
          {mode === "settings" ? "Current password" : "Password"}
          <input
            required
            minLength={8}
            maxLength={128}
            type="password"
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
            placeholder="At least 8 characters"
            value={password}
            onChange={(e) => setPass(e.target.value)}
          />
        </label>
      )}
      {mode !== "login" && (
        <>
          <label>
            Delivery address
            <input
              value={p.address}
              autoComplete="street-address"
              placeholder="House, street and locality"
              onChange={(e) =>
                setP({ ...p, address: e.target.value, lat: null, lng: null })
              }
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label>
              City
              <select
                value={p.city}
                onChange={(e) =>
                  setP({ ...p, city: e.target.value, lat: null, lng: null })
                }
              >
                {cities.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Budget (₹)
              <input
                inputMode="numeric"
                type="number"
                min={1}
                max={100000}
                placeholder="No default"
                value={p.budget ?? ""}
                onChange={(e) =>
                  setP({
                    ...p,
                    budget: e.target.value ? +e.target.value : null,
                  })
                }
              />
            </label>
          </div>
          <div className="between flex-wrap gap-2">
            <button
              type="button"
              className="link"
              onClick={pin}
              disabled={locating}
            >
              <LocateFixed size={17} />
              {locating
                ? "Locating…"
                : p.lat == null
                  ? "Use current location"
                  : "Update GPS pin"}
            </button>
            {p.lat != null && (
              <button
                type="button"
                className="link"
                onClick={() => setP({ ...p, lat: null, lng: null })}
              >
                Clear pin
              </button>
            )}
          </div>
          <details>
            <summary>
              {p.lat != null && p.lng != null
                ? "Delivery pin · " + p.lat.toFixed(5) + ", " + p.lng.toFixed(5)
                : "Precise delivery coordinates"}
            </summary>
            <p className="sub">
              Without coordinates, estimates use the city centre.
            </p>
            <div className="grid grid-cols-2 gap-3 mt-3">
              {(["lat", "lng"] as const).map((k) => (
                <label key={k}>
                  {k === "lat" ? "Latitude" : "Longitude"}
                  <input
                    type="number"
                    step="any"
                    value={p[k] ?? ""}
                    onChange={(e) =>
                      setP({
                        ...p,
                        [k]: e.target.value ? +e.target.value : null,
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          <label>
            Diet
            <select
              value={p.diet}
              onChange={(e) =>
                setP({ ...p, diet: e.target.value as Profile["diet"] })
              }
            >
              {Object.entries(diets).map(([v, label]) => (
                <option value={v} key={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend>Allergens to avoid</legend>
            <div className="flex gap-2 flex-wrap mt-2">
              {allergens.map((a) => (
                <button
                  type="button"
                  className="pill capitalize"
                  aria-pressed={p.allergens.includes(a)}
                  key={a}
                  onClick={() =>
                    setP({
                      ...p,
                      allergens: p.allergens.includes(a)
                        ? p.allergens.filter((k) => k !== a)
                        : [...p.allergens, a],
                    })
                  }
                >
                  {title(a)}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy || locating}>
        {mode === "register"
          ? "Create account"
          : mode === "login"
            ? "Sign in"
            : "Save preferences"}
      </Button>
      {mode !== "settings" ? (
        <Button
          variant="ghost"
          type="button"
          onClick={() => change(mode === "login" ? "register" : "login")}
        >
          {mode === "login"
            ? "New here? Create an account"
            : "Already have an account? Sign in"}
        </Button>
      ) : (
        <>
          {memory && !!memory.dishes.length && (
            <section className="review">
              <strong>Order preferences</strong>
              <p>
                {memory.dishes.join(", ")} from {memory.restaurants.join(", ")}
              </p>
              <p>
                {memory.cuisines.join(", ")} · {money(memory.average_total)}{" "}
                average · spice {memory.average_spice}/5
              </p>
              <Button type="button" variant="outline" onClick={forget}>
                <Trash2 size={16} /> Clear order preferences
              </Button>
            </section>
          )}
          {profile.guest ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => change("login")}
            >
              Sign in or create an account
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={logout}>
              <LogOut size={16} /> Sign out
            </Button>
          )}
        </>
      )}
    </form>
  );
}
