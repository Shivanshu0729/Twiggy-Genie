import { useEffect, useState } from "react";
import { Bookmark, Search, X, ArrowRight, Columns3, Plus } from "lucide-react";
import { api, money, title, type Match, type Pick } from "@/lib/types";
import { Facts, Picture, Veg } from "./food";
import { Button } from "./ui/button";

import { SaveDish, type Shortlist, limit } from "./shortlist";
const filters = [
  { label: "Up to ₹300", params: { max_price: 300 } },
  { label: "Within 30 min", params: { max_eta: 30 } },
  { label: "Jain friendly", params: { diet: "jain" } },
  { label: "Mild", params: { max_spice: 2 } },
];

type Results = { restaurants: Match[]; reason: string };

function SearchDishes({
  veg,
  list,
  open,
}: {
  veg: boolean;
  list: Shortlist;
  open: (food: Pick) => void;
}) {
  const [term, setTerm] = useState("");
  const [applied, setApplied] = useState<string[]>([]);
  const [results, setResults] = useState<Results>();
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      const options = Object.assign(
        {},
        ...filters
          .filter((f) => applied.includes(f.label))
          .map((f) => f.params),
      );
      api<Results>("search_restaurants", {
        query: term,
        open_only: true,
        diet: veg ? "veg" : "nonveg",
        ...options,
      }).then(
        (result) => {
          if (active) setResults(result);
        },
        () => {
          if (active)
            setResults({
              restaurants: [],
              reason: "Couldn’t load dishes. Try again in a moment.",
            });
        },
      );
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [term, applied, veg]);
  // Interleave kitchens so the first screen gives several restaurants a turn.
  const query = term.trim().toLowerCase();
  const items = results?.restaurants
    .flatMap(({ dishes, ...restaurant }) =>
      dishes.map((food, index) => ({ dish: { ...food, restaurant }, index })),
    )
    .sort(
      (a, b) =>
        Number(b.dish.name.toLowerCase().includes(query)) -
          Number(a.dish.name.toLowerCase().includes(query)) ||
        a.index - b.index,
    );
  return (
    <>
      <label className="finder-field">
        <Search size={18} />
        <input
          autoFocus
          aria-label="Find a dish or restaurant"
          placeholder="Try dosa, biryani or a restaurant"
          maxLength={90}
          value={term}
          onChange={(e) => {
            setResults(undefined);
            setTerm(e.target.value);
          }}
        />
        {term && (
          <button
            aria-label="Clear search"
            onClick={() => {
              setResults(undefined);
              setTerm("");
            }}
          >
            <X size={16} />
          </button>
        )}
      </label>
      <div className="finder-filters">
        {filters.map(({ label }) => (
          <button
            key={label}
            className="pill"
            aria-pressed={applied.includes(label)}
            onClick={() => {
              setResults(undefined);
              setApplied(
                applied.includes(label)
                  ? applied.filter((v) => v !== label)
                  : [...applied, label],
              );
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="finder-results"
        key={JSON.stringify([term, applied])}
        aria-busy={!results}
      >
        {!results ? (
          <p role="status">Finding dishes…</p>
        ) : !items?.length ? (
          <p role="status">
            {results.reason || "No matches for these filters."}
          </p>
        ) : (
          items.map(({ dish }) => (
            <article className="finder-row" key={dish.id}>
              <button onClick={() => open(dish)}>
                <Picture cuisine={dish.restaurant.cuisine} name={dish.name} />
                <span className="grow min-w-0">
                  <strong>
                    <Veg food={dish} />
                    {dish.name}
                  </strong>
                  <span className="sub ellipsis">{dish.restaurant.name}</span>
                  <Facts food={dish} />
                </span>
                <b>{money(dish.price)}</b>
              </button>
              <SaveDish dish={dish} list={list} />
            </article>
          ))
        )}
      </div>
    </>
  );
}

function Tradeoff({ items }: { items: Pick[] }) {
  const cheap = [...items].sort(
    (a, b) => a.price - b.price || a.eta_minutes - b.eta_minutes,
  )[0];
  const quick = [...items].sort(
    (a, b) => a.eta_minutes - b.eta_minutes || a.price - b.price,
  )[0];
  const minutes = cheap.eta_minutes - quick.eta_minutes;
  if (items.length < 2) return null;
  const same = items.every(
    (d) => d.price === cheap.price && d.eta_minutes === cheap.eta_minutes,
  );
  return (
    <p className="dish-tradeoff" aria-live="polite">
      {same ? (
        "These dishes have the same price and delivery estimate."
      ) : minutes > 0 ? (
        <>
          The fastest choice saves <b>{minutes} min</b> for{" "}
          <b>{money(quick.price - cheap.price)} more</b> than the cheapest.
        </>
      ) : (
        <>
          <b>{cheap.name}</b> has both the lowest price and the shortest
          delivery estimate.
        </>
      )}
    </p>
  );
}

function DishTable({
  list,
  add,
  search,
}: {
  list: Shortlist;
  add: (p: Pick) => void;
  search: () => void;
}) {
  const { items, toggle } = list;
  const cheapest = Math.min(...items.map((d) => d.price));
  const fastest = Math.min(...items.map((d) => d.eta_minutes));
  const best = Math.max(...items.map((d) => d.rating));
  const rows: [string, (p: Pick) => string, ((p: Pick) => boolean)?][] = [
    ["Price", (d) => money(d.price), (d) => d.price === cheapest],
    [
      "Delivery",
      (d) => d.eta_minutes + " min",
      (d) => d.eta_minutes === fastest,
    ],
    ["Rating", (d) => d.rating.toFixed(1) + " / 5", (d) => d.rating === best],
    ["Prep", (d) => d.prep_minutes + " min"],
    [
      "Diet",
      (d) =>
        d.veg_type === "veg" ? "Veg" : d.veg_type === "egg" ? "Egg" : "Non-veg",
    ],
    ["Jain", (d) => (d.jain_friendly ? "Yes" : "No")],
    ["Spice", (d) => d.spice_level + " / 5"],
    ["Allergens", (d) => d.allergens.map(title).join(", ") || "None listed"],
  ];
  if (!items.length)
    return (
      <div className="finder-empty">
        <Columns3 size={38} strokeWidth={1.5} />
        <h3>Which dish wins?</h3>
        <p>
          Bookmark up to three dishes to compare prices, delivery estimates and
          listed allergens in this tab. Reloading clears your shortlist.
        </p>
        <Button onClick={search}>
          Find dishes <ArrowRight size={15} />
        </Button>
      </div>
    );
  return (
    <>
      <Tradeoff items={items} />
      <div className="table-wrap">
        <table className="dish-table">
          <caption className="sr-only">
            Shortlisted dishes and listed allergens
          </caption>
          <thead>
            <tr>
              <td>
                {items.length < limit && (
                  <button onClick={search} className="link">
                    <Plus size={14} /> Find more
                  </button>
                )}
              </td>
              {items.map((d) => (
                <th key={d.id} scope="col">
                  <div>
                    <Picture cuisine={d.restaurant.cuisine} name={d.name} />
                    <button
                      aria-label={"Remove " + d.name + " from shortlist"}
                      onClick={() => toggle(d)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  {d.name}
                  <small>{d.restaurant.name}</small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([heading, value, win]) => (
              <tr key={heading}>
                <th scope="row">{heading}</th>
                {items.map((d) => (
                  <td key={d.id}>
                    <span
                      className={
                        win && win(d) && items.some((i) => !win(i))
                          ? "best"
                          : ""
                      }
                    >
                      {value(d)}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Cart</th>
              {items.map((d) => (
                <td key={d.id}>
                  <button
                    aria-label={"Add " + d.name + " to cart"}
                    onClick={() => add(d)}
                  >
                    Add <Plus size={14} />
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="sub">
        One restaurant per cart. For allergies, check with the kitchen before
        ordering.
      </p>
    </>
  );
}

export function Finder({
  city,
  veg,
  list,
  compare,
  change,
  open,
  add,
}: {
  city: string;
  veg: boolean;
  list: Shortlist;
  compare: boolean;
  change: (value: boolean) => void;
  open: (dish: Pick) => void;
  add: (dish: Pick) => void;
}) {
  return (
    <div className="finder">
      <div className="finder-nav">
        <button onClick={() => change(false)} aria-pressed={!compare}>
          <Search size={16} />
          Find dishes
        </button>
        <button onClick={() => change(true)} aria-pressed={compare}>
          <Bookmark size={16} />
          Shortlist ({list.items.length})
        </button>
      </div>
      <p className="sub">
        {city} ·{" "}
        {compare ? (
          "Shortlist clears on reload or preference changes"
        ) : (
          <>Open kitchens{veg ? " · Veg only" : ""} · Your preferences apply</>
        )}
      </p>
      <div hidden={compare}>
        <SearchDishes list={list} veg={veg} open={open} />
      </div>
      {compare && (
        <DishTable list={list} add={add} search={() => change(false)} />
      )}
      {!compare && (
        <button className="compare-footer" onClick={() => change(true)}>
          <Bookmark size={16} /> {list.items.length} of {limit} shortlisted
          <b>
            Compare dishes <ArrowRight size={16} />
          </b>
        </button>
      )}
    </div>
  );
}
