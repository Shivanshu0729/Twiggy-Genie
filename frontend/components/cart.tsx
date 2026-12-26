import { Invite } from "./group";
import {
  Plus,
  Minus,
  ShoppingBasket,
  ChevronRight,
  Clock3,
  Trash2,
  ArrowRight,
  ShieldCheck,
  MapPin,
} from "lucide-react";
import { type Profile, type Cart, money, diets } from "@/lib/types";
import { Button } from "./ui/button";
import { Veg, Picture } from "./food";
export function Basket({
  cart,
  profile,
  mutate,
  update,
  discover,
  settings,
  review,
}: {
  cart: Cart;
  profile: Profile;
  update: (c: Cart) => void;
  mutate: (op: string, args: object) => void;
  discover: () => void;
  settings: () => void;
  review: () => void;
}) {
  return (
    <aside className="basket">
      <h2>
        <ShoppingBasket size={23} />
        Your cart
        <span className="count">
          {cart.items.reduce((a, b) => a + b.quantity, 0)}
        </span>
      </h2>
      {cart.restaurant ? (
        <>
          <div className="basket-body">
            <div className="between">
              <strong>{cart.restaurant.name}</strong>
              <button
                aria-label="Clear cart"
                className="round"
                onClick={() => mutate("clear_cart", {})}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <span className="facts">
              <Clock3 size={14} /> {cart.eta_minutes} min ·{" "}
              {cart.restaurant.cuisine}
            </span>
            {cart.items.map((d) => (
              <div className="line" key={d.id}>
                <Picture name={d.name} cuisine={cart.restaurant!.cuisine} />
                <div className="grow">
                  <div className="line-name">
                    <Veg food={d} />
                    {d.name}
                  </div>
                  <div className="between">
                    <div className="stepper">
                      <button
                        aria-label="Decrease"
                        onClick={() =>
                          d.quantity === 1
                            ? mutate("remove_from_cart", { dish_id: d.id })
                            : mutate("update_cart_item", {
                                dish_id: d.id,
                                quantity: d.quantity - 1,
                              })
                        }
                      >
                        <Minus size={14} />
                      </button>
                      {d.quantity}
                      <button
                        aria-label="Increase"
                        onClick={() =>
                          mutate("update_cart_item", {
                            dish_id: d.id,
                            quantity: d.quantity + 1,
                          })
                        }
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                    <strong>{money(d.subtotal)}</strong>
                  </div>
                </div>
                <button
                  aria-label={"Remove " + d.name}
                  className="delete"
                  onClick={() => mutate("remove_from_cart", { dish_id: d.id })}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <button className="link mt-4" onClick={discover}>
              <Plus size={15} /> Add more items
            </button>
            <Invite
              key={cart.revision}
              revision={cart.revision}
              update={update}
            />
          </div>
          <div className="bill">
            <button className="deliver" onClick={settings}>
              <MapPin size={17} />
              <span className="ellipsis">
                {profile.address || profile.city}
              </span>
              <ChevronRight size={16} />
            </button>
            {profile.budget && (
              <div className="budget-meter">
                <div className="between">
                  <span>Budget · {money(profile.budget)}</span>
                  <b>
                    {money(Math.abs(profile.budget - cart.total))}{" "}
                    {cart.total > profile.budget ? "over" : "left"}
                  </b>
                </div>
                <progress
                  aria-label="Budget used"
                  max={profile.budget}
                  value={Math.min(cart.total, profile.budget)}
                  className={cart.total > profile.budget ? "exceeded" : ""}
                />
              </div>
            )}
            <div className="between">
              <h3>Total</h3>
              <h3>{money(cart.total)}</h3>
            </div>
            <Button className="w-full" onClick={review}>
              Review order <ArrowRight size={17} />
            </Button>
          </div>
        </>
      ) : (
        <div className="empty-cart">
          <div className="table-setting" aria-hidden="true">
            <div className="cloth" />
            <svg
              viewBox="0 0 206 145"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="103" cy="73" r="54" fill="#fffef8" />
              <circle cx="103" cy="73" r="43" strokeWidth="1.6" />
              <path
                d="M74 75Q76 89 86 95M118 42Q128 47 132 57"
                strokeWidth="1.6"
              />
              <g fill="#fffef8">
                <path d="M23 26v27q0 5 6 8l-2 48q3 9 8 1l-1-49q6-3 6-8V26m-11 0v21m5-21v21" />
                <path d="M179 27q-12 7-13 43l9 2-2 38q4 7 8 0l-1-82Z" />
              </g>
              <path d="M89 64v6m26-6v6M94 80q9 11 17 0" strokeWidth="3" />
              <path d="M59 16 54 7m16 4-1-8M51 23l-9-6m103 108 6 9m-17-4 1 9m18-20 9 6" />
            </svg>
          </div>
          <h3>Your cart is empty</h3>
          <p>Pick a dish or ask Genie to put a meal together for you.</p>
          <button onClick={discover} className="link">
            Explore restaurants <ArrowRight size={15} />
          </button>
        </div>
      )}
      <button className="safety" onClick={settings}>
        <ShieldCheck size={20} />
        <span>
          <strong>Food preferences</strong>
          <span className="sub">
            {diets[profile.diet]} ·{" "}
            {profile.allergens.length
              ? profile.allergens.length + " excluded"
              : "No allergens set"}
          </span>
        </span>
        <ChevronRight size={16} />
      </button>
    </aside>
  );
}
