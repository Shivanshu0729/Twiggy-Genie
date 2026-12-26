import { useState } from "react";
import {
  Sun,
  MoonStar,
  Sunrise,
  Clock3,
  Minus,
  Plus,
  UsersRound,
  Wallet,
  Star,
  Sparkles,
  ChevronDown,
  ArrowRight,
} from "lucide-react";
import { money, title, type Meal, type Profile, type Pick } from "@/lib/types";
import { Picture, Veg } from "./food";

export function MealPlanner({
  profile,
  greeting,
  send,
  busy,
}: {
  profile: Profile;
  greeting: string;
  send: (s: string) => void;
  busy: boolean;
}) {
  const [people, setPeople] = useState(
    profile.budget && profile.budget < 600 ? 2 : 3,
  );
  const [budget, setBudget] = useState(String(profile.budget || 900));
  const Icon =
    greeting === "morning"
      ? Sunrise
      : greeting === "afternoon"
        ? Sun
        : MoonStar;
  const share = Math.floor(Number(budget) / people);
  return (
    <section className="meal-hero">
      <div className="platter" aria-hidden="true">
        <div className="platter-photo" />
        <svg
          viewBox="0 0 100 100"
          className="sprig"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M91 91Q42 72 20 16m56 66Q45 84 31 74Q60 64 76 82Zm-19-15Q35 64 24 52Q48 51 57 67Zm-23-23Q9 42 6 24Q27 28 34 44Zm8 3Q49 26 41 9Q31 28 42 47Zm19 17Q73 45 60 28Q51 44 61 64Z" />
        </svg>
        {share > 0 && share <= 100000 && people > 1 && (
          <div
            className={share >= 10000 ? "per-head large-amount" : "per-head"}
          >
            <strong>{money(share)}</strong>
            <small>per person</small>
          </div>
        )}
      </div>
      <div className="planner-body">
        <span>
          <Icon size={16} />
          Good {greeting}
          {profile.name ? ", " + profile.name.split(" ")[0] : ""}!
        </span>
        <h1>
          Plan a meal <em>{people === 1 ? "for one" : "together"}</em>
        </h1>
        <p>Compare meals by price, delivery time and rating.</p>
        <form
          className="planner-bar"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy)
              send(
                "Compare meals for " +
                  people +
                  " " +
                  (people === 1 ? "person" : "people") +
                  " under ₹" +
                  budget +
                  " total",
              );
          }}
        >
          <div className="person-count">
            <button
              type="button"
              aria-label="Fewer people"
              disabled={people === 1}
              onClick={() => setPeople(people - 1)}
            >
              <Minus size={15} />
            </button>
            <output aria-label="People" aria-live="polite">
              <UsersRound size={16} />
              {people}
            </output>
            <button
              type="button"
              aria-label="More people"
              disabled={people === 6}
              onClick={() => setPeople(people + 1)}
            >
              <Plus size={15} />
            </button>
          </div>
          <label className="meal-budget">
            <b>₹</b>
            <input
              aria-label="Total meal budget"
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              required
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
            total
          </label>
          <button className="compare" disabled={busy}>
            Compare meals <ArrowRight size={17} />
          </button>
        </form>
      </div>
    </section>
  );
}

const choices = { price: "Cheapest", eta: "Fastest", rating: "Top rated" };
const markers = { price: Wallet, eta: Clock3, rating: Star };

export function MealOptions({
  meals,
  active,
  send,
  show,
}: {
  meals: Meal[];
  active: boolean;
  send: (s: string) => void;
  show: (dish: Pick) => void;
}) {
  const cheapest = meals.find((m) => m.wins.includes("price"))!;
  const fastest = meals.find((m) => m.wins.includes("eta"))!;
  const gap = cheapest.eta_minutes - fastest.eta_minutes;
  return (
    <div className="comparison">
      {gap > 0 && (
        <p className="tradeoff">
          <Sparkles size={16} />
          The fastest plan saves {gap} min for{" "}
          {money(fastest.total - cheapest.total)} more.
        </p>
      )}
      <div className="meal-grid">
        {meals.map((m, i) => {
          const Icon = markers[m.wins[0]];
          const split = m.shares.map((n) => money(n)).join(" + ");
          return (
            <section className={"meal-option winner-" + m.wins[0]} key={i}>
              <div className="winner">
                <Icon size={15} />
                {m.wins.map((v) => choices[v]).join(" · ")}
              </div>
              <div className="option-summary">
                <strong>{money(m.total)}</strong>
                <div>
                  <Clock3 size={13} />
                  {m.eta_minutes} min <Star fill="currentColor" size={13} />
                  {m.average_rating.toFixed(1)}
                </div>
              </div>
              <div className="kitchen">
                <Picture
                  name={m.dishes[0].name}
                  cuisine={m.restaurant.cuisine}
                />
                <div>
                  {m.restaurant.name}
                  <small>{m.restaurant.cuisine}</small>
                </div>
              </div>
              <div className="meal-items">
                {m.dishes.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => show({ ...d, restaurant: m.restaurant })}
                    aria-label={"Details for " + d.name}
                  >
                    <Veg food={d} />
                    <span className="grow">
                      <strong>{d.name}</strong>
                      <small>
                        {d.allergens.length
                          ? "Contains " + d.allergens.map(title).join(", ")
                          : "No allergens listed"}
                      </small>
                    </span>
                    <b>{money(d.price)}</b>
                  </button>
                ))}
              </div>
              {m.shares.length > 1 && (
                <details className="meal-split">
                  <summary>
                    Split {m.shares.length} ways
                    <ChevronDown size={14} />
                  </summary>
                  <p>
                    {split} = {money(m.total)}
                  </p>
                  <small>Suggested shares only. One person checks out.</small>
                </details>
              )}
              {active && (
                <button
                  className="choose-meal"
                  onClick={() =>
                    send(
                      "Add the " + choices[m.wins[0]].toLowerCase() + " plan",
                    )
                  }
                >
                  Add {choices[m.wins[0]].toLowerCase()} plan{" "}
                  <ArrowRight size={15} />
                </button>
              )}
            </section>
          );
        })}
      </div>
      {active && (
        <div className="plan-refine">
          {["Within 30 minutes", "Make it vegetarian", "No peanuts"].map(
            (text) => (
              <button key={text} onClick={() => send(text)}>
                {text}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
