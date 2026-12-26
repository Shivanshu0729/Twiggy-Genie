import { SaveDish, type Shortlist } from "./shortlist";
import Image from "next/image";
import {
  Clock3,
  Plus,
  Star,
  ChevronRight,
  MapPin,
  Check,
  Truck,
  ShoppingBag,
  ChefHat,
  PackageCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  api,
  type Food,
  type Restaurant,
  type Pick,
  type Order,
  type DeliveryRoute,
  type Cart,
  title,
  money,
  time,
  photo,
} from "@/lib/types";
import { Delivery } from "./delivery";
import { Celebration, PaymentReceipt } from "./payment";
import { Button } from "./ui/button";

export function Picture({
  name,
  cuisine,
  cls = "",
}: {
  name?: string;
  cuisine: string;
  cls?: string;
}) {
  return (
    <span className={"photo " + cls}>
      <Image
        src={"/" + photo(cuisine, name) + ".jpg"}
        fill
        sizes="(max-width: 600px) 55vw, 320px"
        alt=""
        unoptimized
      />
    </span>
  );
}
export function Veg({ food }: { food: Food }) {
  return (
    <span
      className={"diet-dot " + food.veg_type}
      aria-label={food.veg_type}
      title={food.veg_type}
    >
      <i />
    </span>
  );
}
export function Facts({ food }: { food: Food }) {
  return (
    <span className="facts">
      <span>
        <Star size={14} fill="#f6a819" stroke="#f6a819" />
        {food.rating.toFixed(1)}
      </span>
      <i />
      <span>
        <Clock3 size={13} />
        {food.eta_minutes} min
      </span>
    </span>
  );
}
export function Cards({
  items,
  list,
  open,
  add,
}: {
  items: Pick[];
  list?: Shortlist;
  open: (p: Pick) => void;
  add: (p: Pick, i: number) => void;
}) {
  return (
    <div className="cards">
      {items.map((p, i) => (
        <article className="food-card" key={p.id}>
          <button className="card-main" onClick={() => open(p)}>
            <Picture name={p.name} cuisine={p.restaurant.cuisine} />
            <Veg food={p} />
            <span className="card-info">
              <strong>{p.name}</strong>
              <span className="sub ellipsis">{p.restaurant.name}</span>
              <Facts food={p} />
              <b>{money(p.price)}</b>
            </span>
          </button>
          {list && <SaveDish dish={p} list={list} />}
          <button
            className="add"
            onClick={() => add(p, i)}
            aria-label={"Add " + p.name}
          >
            <Plus size={20} strokeWidth={2.4} />
          </button>
        </article>
      ))}
    </div>
  );
}
export function Details({ food }: { food: Food }) {
  return (
    <div className="dish-facts">
      <Facts food={food} />
      <span>
        {food.veg_type === "veg"
          ? "Vegetarian"
          : food.veg_type === "egg"
            ? "Contains egg"
            : "Non-veg"}
        {food.jain_friendly ? " · Jain friendly" : ""}
      </span>
      <span>
        Spice {food.spice_level}/5 · {food.prep_minutes} min prep
      </span>
      <span>
        Allergens listed · {food.allergens.map(title).join(", ") || "None"}
      </span>
    </div>
  );
}
export function RestaurantRow({
  item,
  open,
}: {
  item: Restaurant;
  open: () => void;
}) {
  return (
    <button className="row" onClick={open}>
      <Picture cuisine={item.cuisine} />
      <span className="grow">
        <strong>{item.name}</strong>
        <span className="sub">
          {item.cuisine} · {"₹".repeat(item.price_band)}
        </span>
        <span className="facts">
          <Star size={14} fill="#f6a819" stroke="#f6a819" />
          {item.rating.toFixed(1)} · {item.is_open ? "Open" : "Closed"} ·{" "}
          {item.open_hours}
        </span>
      </span>
      <ChevronRight size={20} />
    </button>
  );
}
export function Review({ cart }: { cart: Cart }) {
  return (
    <section className="review">
      <strong>{cart.restaurant?.name || "Your cart"}</strong>
      {cart.items.map((d) => (
        <div className="between" key={d.id}>
          <span>
            {d.quantity} × {d.name}
          </span>{" "}
          {money(d.subtotal)}
        </div>
      ))}
      <div className="between border-t pt-3">
        <b>Total</b>
        <b>{money(cart.total)}</b>
      </div>
      {!!cart.items.length && (
        <span className="sub">
          Estimated delivery in {cart.eta_minutes} min
        </span>
      )}
    </section>
  );
}
const stages = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];
const symbols = [ShoppingBag, Check, ChefHat, Truck, PackageCheck];
export function Tracking({
  initial,
  celebrate,
  refresh,
  fail,
}: {
  initial: Order;
  celebrate: boolean;
  refresh: () => void;
  fail: (s: string) => void;
}) {
  const [order, setOrder] = useState(initial);
  const [route, setRoute] = useState<DeliveryRoute>();
  const [reconnecting, setRetry] = useState(false);
  const finished = ["CANCELLED", "DELIVERED"].includes(order.status);
  useEffect(() => {
    if (!route?.rider || finished) return;
    const timeout = window.setTimeout(
      () =>
        setRoute((current) =>
          current === route
            ? { ...route, source: "stale", rider: null }
            : current,
        ),
      30000,
    );
    return () => window.clearTimeout(timeout);
  }, [route, finished]);
  useEffect(() => {
    if (finished) return;
    const es = new EventSource("/api/orders/" + initial.order_id + "/events");
    es.addEventListener("order", (e) => {
      setOrder(JSON.parse(e.data));
      setRetry(false);
    });
    es.addEventListener("route", (event) => {
      setRoute(JSON.parse(event.data));
      setRetry(false);
    });
    es.addEventListener("unavailable", () => {
      es.close();
      setRetry(true);
    });
    es.onerror = () => {
      setRetry(true);
      setRoute(undefined);
    };
    return () => es.close();
  }, [initial.order_id, finished]);
  return (
    <section className="track">
      {celebrate && !finished && <Celebration />}
      <div className="between">
        <strong>Order #{order.order_id.slice(-7)}</strong>
        <span className="sub">{time(order.created)}</span>
      </div>
      <h3 className={finished ? "" : "arrival-time"}>
        {finished
          ? title(order.status.toLowerCase())
          : "Arriving around " + time(order.arrival)}
      </h3>
      {order.status !== "CANCELLED" && (
        <ol className="timeline">
          {stages.map((s, i) => {
            const Icon = symbols[i];
            return (
              <li
                aria-current={s === order.status ? "step" : undefined}
                className={i <= stages.indexOf(order.status) ? "reached" : ""}
                key={s}
              >
                <Icon size={17} />
                <span>{title(s.toLowerCase())}</span>
              </li>
            );
          })}
        </ol>
      )}
      {reconnecting && <p role="status">Reconnecting to delivery updates…</p>}
      {!finished &&
        !reconnecting &&
        (route ? (
          <Delivery route={route} order={order} change={setRoute} />
        ) : (
          <p className="sub">Loading delivery map…</p>
        ))}
      <PaymentReceipt order={order} />
      <Review cart={order} />
      {order.cancellable && (
        <Button
          variant="outline"
          onClick={async () => {
            try {
              setOrder(
                await api<Order>("cancel_order", { order_id: order.order_id }),
              );
              refresh();
            } catch (e) {
              fail((e as Error).message);
            }
          }}
        >
          Cancel order
        </Button>
      )}
    </section>
  );
}
export function Location({ city, open }: { city: string; open: () => void }) {
  return (
    <button className="location" onClick={open}>
      <MapPin size={18} />
      {city}
      <ChevronRight className="rotate-90" size={15} />
    </button>
  );
}
