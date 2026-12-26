import { useState, useEffect } from "react";
import { Users, Plus, Check } from "lucide-react";
import { type Cart, type Menu, api, money, title } from "@/lib/types";
import { Picture, Veg } from "./food";
import { Button } from "./ui/button";

export function Invite({
  revision,
  update,
}: {
  revision: number;
  update: (c: Cart) => void;
}) {
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!link) return;
    const timer = setInterval(async () => {
      try {
        const current = await api<Cart>("view_cart", {});
        if (current.revision !== revision) update(current);
      } catch {
        setMsg("Couldn’t refresh the cart.");
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [revision, link, update]);
  async function invite() {
    try {
      const { token } = await api<{ token: string }>("group/invite", {});
      setLink(location.origin + "/group#" + token);
      setMsg("");
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  async function revoke() {
    try {
      await api("group/invite", undefined, "DELETE");
      setLink("");
      setMsg("Link revoked.");
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  return (
    <section className="mt-4">
      {link ? (
        <div className="space-y-2 text-xs">
          <strong>Invite one friend</strong>
          <p>
            One dish, valid for 10 minutes or until the cart changes. Only you
            can check out.
          </p>
          <input
            className="w-full p-2 border rounded-md"
            aria-label="Invitation link"
            value={link}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <div className="between">
            <button
              className="link"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  setMsg("Copied");
                } catch {
                  setMsg("Select the link and copy it manually.");
                }
              }}
            >
              Copy link
            </button>
            <button className="link" onClick={revoke}>
              Revoke
            </button>
          </div>
        </div>
      ) : (
        <button className="link" onClick={invite}>
          <Users size={15} /> Invite a friend
        </button>
      )}
      {msg && (
        <p className="sub" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
export function Join() {
  const [result, setResult] = useState<Menu>();
  const [msg, setMsg] = useState("");
  const [added, setAdded] = useState("");
  useEffect(() => {
    api<Menu>("group/menu", { token: location.hash.slice(1) })
      .then(setResult)
      .catch((e) => setMsg(e.message));
  }, []);
  async function share(id: string) {
    try {
      const r = await api<{ added: string }>("group/add", {
        token: location.hash.slice(1),
        dish_id: id,
      });
      setAdded(r.added);
      setMsg("");
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  return (
    <section>
      <h1>Group order</h1>
      {msg && (
        <p className="mt-4" role="alert">
          {msg}
        </p>
      )}
      {added ? (
        <div className="no-orders">
          <Check />
          <h2>{added} added</h2>
          <p>The host will review and place the order.</p>
        </div>
      ) : result ? (
        <>
          <h3 className="mt-5">
            {result.restaurant.name} · {result.restaurant.city}
          </h3>
          <p className="my-3">
            Pick one dish for the host’s cart. Check the allergen labels before
            adding.
          </p>
          {result.dishes.map((d) => (
            <div className="row" key={d.id}>
              <Picture cuisine={result.restaurant.cuisine} name={d.name} />
              <div className="grow">
                <strong>
                  <Veg food={d} /> {d.name}
                </strong>
                <p>
                  {money(d.price)} · Spice {d.spice_level}/5
                </p>
                <p className="sub">
                  Allergens ·{" "}
                  {d.allergens.map(title).join(", ") || "None listed"}
                </p>
              </div>
              <Button
                disabled={!d.available}
                aria-label={"Contribute " + d.name}
                onClick={() => share(d.id)}
              >
                <Plus size={16} />
              </Button>
            </div>
          ))}
        </>
      ) : !msg ? (
        <div className="skeleton" />
      ) : null}
    </section>
  );
}
