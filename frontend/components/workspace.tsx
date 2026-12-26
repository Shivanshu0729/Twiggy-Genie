"use client";
import { useEffect, useRef, useState } from "react";
import {
  Plus,
  PlugZap,
  MessagesSquare,
  Bookmark,
  Languages,
  Compass,
  ReceiptText,
  Settings2,
  MessageSquare,
  ChevronRight,
  Flame,
  Leaf,
  Clock3,
  Dices,
  Menu as MenuIcon,
  ShoppingBag,
  ChevronLeft,
  Search,
  Utensils,
  Check,
  BellRing,
  LoaderCircle,
  ArrowUpRight,
  LogIn,
} from "lucide-react";
import {
  api,
  type Profile,
  type Tool,
  type PaymentMethod,
  type Memory,
  type Match,
  type Pick,
  type Menu,
  type Cart,
  type Order,
  type Message,
  type Thread,
  type Quote,
  ServiceError,
  money,
  time,
  title,
} from "@/lib/types";
import { PaymentChoice, paymentLabel } from "./payment";
import { Panel } from "./ui/dialog";
import { Button } from "./ui/button";
import {
  Picture,
  Cards,
  Location,
  Review,
  RestaurantRow,
  Tracking,
  Veg,
  Details,
} from "./food";
import { Brand, Sprout } from "./mark";
import { Finder } from "./finder";
import { limit, SaveDish } from "./shortlist";
import { Composer } from "./composer";
import { Join } from "./group";
import { Basket } from "./cart";
import { Account } from "./account";
import { AssistantLink } from "./assistant-link";
import { MealPlanner, MealOptions } from "./meal-planner";

type Modal =
  | "connect"
  | "find"
  | "shortlist"
  | "settings"
  | "login"
  | "register"
  | "menu"
  | "cart"
  | "review"
  | "details"
  | "permission"
  | null;
const empty: Cart = {
  restaurant: null,
  items: [],
  total: 0,
  eta_minutes: 0,
  revision: 0,
  high_value: false,
  over_budget: false,
};
const labels = {
  find: "Find your dish",
  shortlist: "Compare dishes",
  connect: "Connect an assistant",
  settings: "Your preferences",
  login: "Welcome back",
  register: "Create an account",
  cart: "Your cart",
  menu: "Navigation",
  review: "Review your order",
  details: "Dish details",
  permission: "Confirm change",
};
const pathOf = (s: string) => (s === "/" ? "chat" : s.slice(1));
function greeting() {
  const hour = Number(
    new Date().toLocaleString("en-GB", {
      hour: "2-digit",
      timeZone: "Asia/Kolkata",
      hour12: false,
    }),
  );
  return hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
}
function highlights(matches: Match[]) {
  const all = matches.flatMap(({ dishes, ...r }) =>
    dishes.map((d) => ({ ...d, restaurant: r })),
  );
  const picks: Pick[] = [];
  for (const regex of [
    /paneer butter masala/i,
    /dosa/i,
    /gulab jamun/i,
    /biryani/i,
    /salad/i,
    /noodles/i,
    /chicken/i,
    /./,
  ]) {
    const p = all.find(
      (d) =>
        regex.test(d.name) &&
        !picks.some(
          (i) =>
            i.restaurant_id === d.restaurant_id ||
            i.restaurant.cuisine === d.restaurant.cuisine,
        ),
    );
    if (p) picks.push(p);
    if (picks.length === 3) break;
  }
  for (const p of all)
    if (picks.length < 3 && !picks.some((i) => i.id === p.id)) picks.push(p);
  return picks;
}

export default function Workspace() {
  const [profile, setProfile] = useState<Profile>();
  const [linkedUntil, setLinkedUntil] = useState(0);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  useEffect(() => {
    if (!profile) return;
    let alive = true;
    api<{ expires?: number }>("assistant")
      .then((data) => {
        if (alive) setLinkedUntil(data.expires || 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [profile]);
  useEffect(() => {
    if (!linkedUntil) return;
    let alive = true;
    const interval = setInterval(() => {
      if (Date.now() >= linkedUntil * 1000) {
        setLinkedUntil(0);
        return;
      }
      if (!document.hidden && !busy && !submitting.current) {
        api<Cart>("view_cart", {})
          .then((result) => {
            if (alive)
              setCart((prev) =>
                result.revision > prev.revision ? result : prev,
              );
          })
          .catch(() => {});
      }
    }, 4000);
    return () => {
      alive = false;
      clearInterval(interval);
    };
  }, [linkedUntil, busy]);
  const [view, setView] = useState("chat");
  const [modal, setModal] = useState<Modal>(null);
  const [cart, setCart] = useState<Cart>(empty);
  const [memory, setMemory] = useState<Memory>();
  const [menu, setMenu] = useState<Menu>();
  const [dish, setDish] = useState<Pick>();
  const [quote, setQuote] = useState<Quote>();
  const [celebrating, celebrate] = useState("");
  const chatMethod = useRef<PaymentMethod>("cod");
  const [ack, setAck] = useState(false);
  const [permission, setPermission] = useState<{
    message: string;
    run: () => void;
  }>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [order, setOrder] = useState<Order>();
  const [matches, setMatches] = useState<Match[]>([]);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [chatId, setId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);

  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState("");
  const [voice, setVoice] = useState(false);
  const [error, fail] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("rating");
  const [onlyVeg, setVeg] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);

  const [saved, setSaved] = useState<Pick[]>([]);
  const shortlist = {
    items: saved,
    toggle: (dish: Pick) => {
      if (saved.some((d) => d.id === dish.id)) {
        setSaved(saved.filter((d) => d.id !== dish.id));
      } else if (saved.length < limit) {
        setSaved([...saved, dish]);
        if (!modal) setNotice("Saved to shortlist");
      } else {
        setModal("shortlist");
        setNotice("Remove a dish before adding another.");
      }
    },
  };
  useEffect(() => {
    function find(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !modal &&
        profile &&
        !busy &&
        !loading
      ) {
        event.preventDefault();
        setModal("find");
      }
    }
    window.addEventListener("keydown", find);
    return () => window.removeEventListener("keydown", find);
  }, [busy, modal, profile, loading]);
  const serial = useRef(0);

  function handle(e: unknown) {
    fail(e instanceof Error ? e.message : "Please try again.");
  }
  async function sync() {
    const [basket, history, prefs] = await Promise.all([
      api<Cart>("view_cart", {}),
      api<Thread[]>("chats"),
      api<Memory>("get_preferences", {}),
    ]);
    setCart(basket);
    setThreads(history);
    setMemory(prefs);
  }
  async function browse(
    search = "",
    category = "",
    sorting = "rating",
    veg = false,
  ) {
    const result = await api<{ restaurants: Match[] }>("search_restaurants", {
      query: search,
      cuisine: category,
      sort: sorting,
      open_only: false,
      diet: veg ? "veg" : "nonveg",
    });
    return result.restaurants;
  }
  async function go(page: string, replace = false, veg = onlyVeg) {
    if (busy) return;
    const id = ++serial.current;
    setModal(null);
    setLoading(true);
    fail("");
    setView(page);
    setQuery("");
    setFilter("");
    setSort("rating");
    setMenu(undefined);
    setOrder(undefined);
    celebrate("");
    chatMethod.current = "cod";
    const url = page === "chat" ? "/" : "/" + page;
    if (location.pathname !== url)
      window.history[replace ? "replaceState" : "pushState"](null, "", url);
    try {
      const key = page.split("/")[1];
      if (page === "chat" || page.startsWith("chat/")) {
        setId(key || "");
        setMessages([]);
        if (key) {
          const m = await api<Message[]>("chats/" + key);
          if (serial.current === id) setMessages(m);
        } else {
          const r = await browse("", "", "rating", veg);
          if (serial.current === id)
            setPicks(highlights(r.filter((i) => i.is_open)));
        }
      } else if (page === "group") {
        return;
      } else if (page === "discover") {
        const r = await browse("", "", "rating", veg);
        if (serial.current === id) setMatches(r);
      } else if (page.startsWith("restaurant/")) {
        const m = await api<Menu>("get_menu", {
          restaurant_id: key,
          diet: veg ? "veg" : "nonveg",
        });
        if (serial.current === id) setMenu(m);
      } else if (page === "orders") await loadOrders();
      else if (page.startsWith("order/"))
        setOrder(await api<Order>("track_order", { order_id: key }));
      else if (["login", "register", "settings"].includes(page)) {
        setView("chat");
        setModal(page as Modal);
        setPicks(highlights((await browse()).filter((i) => i.is_open)));
      } else return go("chat", true);
    } catch (e) {
      handle(e);
    } finally {
      if (serial.current === id) {
        setLoading(false);
        if (scroll.current) scroll.current.scrollTop = 0;
      }
    }
  }
  async function loadOrders() {
    setOrders((await api<{ orders: Order[] }>("list_orders", {})).orders);
  }
  async function init() {
    try {
      const p = await api<Profile>("guest", {});
      setProfile(p);
      await Promise.all([sync(), go(pathOf(location.pathname), true)]);
    } catch (e) {
      handle(e);
    }
  }
  useEffect(() => {
    void init();
    function back() {
      void go(pathOf(location.pathname), true);
    }
    function update() {
      if (!document.hidden) sync().catch(handle);
    }
    window.addEventListener("popstate", back);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.removeEventListener("popstate", back);
      document.removeEventListener("visibilitychange", update);
    };
    // Bootstrap the authenticated browser session just once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const isChat = view.startsWith("chat");
  const lastPreview = messages.at(-1)?.preview;
  const paymentReady =
    !!lastPreview && !busy && lastPreview.revision === cart.revision;
  useEffect(() => {
    if (isChat && !loading && scroll.current && messages.length) {
      const success = scroll.current.querySelector(".celebrate");
      if (messages.at(-1)?.meals) {
        scroll.current
          .querySelector(".assistant:last-child")
          ?.scrollIntoView({ block: "start" });
      } else if (messages.at(-1)?.order && success)
        success.scrollIntoView({ block: "start" });
      else scroll.current.scrollTop = scroll.current.scrollHeight;
    }
  }, [messages, activity, paymentReady, loading, isChat]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function send(text: string) {
    if (busy) return;
    setBusy(true);
    fail("");
    setModal(null);
    celebrate("");
    const selected_payment = chatMethod.current;
    chatMethod.current = "cod";
    setActivity("Checking your request");
    const start: Message[] = [...messages, { role: "user", text }];
    setMessages(start);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          selected_payment,
          chat_id: chatId || null,
        }),
      });
      if (!res.ok || !res.body)
        throw new Error(
          (await res.json()).message || "Couldn’t send that message.",
        );
      let buffer = "",
        reply = "",
        complete = false;
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += chunk.value;
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const [event, line] = part.split("\n");
          const data = JSON.parse(line.slice(6));
          if (event === "event: chat") {
            setId(data.id);
            window.history.replaceState(null, "", "/chat/" + data.id);
          }
          if (event === "event: tool") setActivity(data.label);
          if (event === "event: notice") setNotice(data.message);
          if (event === "event: delta") {
            setActivity("");
            reply += data.text;
            setMessages([...start, { role: "assistant", text: reply }]);
          }
          if (event === "event: done") {
            complete = true;
            if (
              data.order &&
              data.tools?.some((t: Tool) => t.name === "place_order" && t.ok)
            )
              celebrate(data.order.order_id);
            setMessages([...start, { role: "assistant", ...data }]);
            if (voice && window.speechSynthesis) {
              const u = new SpeechSynthesisUtterance(data.text);
              u.lang = "en-IN";
              window.speechSynthesis.speak(u);
            }
          }
        }
      }
      if (!complete)
        throw new Error("Chat interrupted. Check your cart before retrying.");
    } catch (e) {
      handle(e);
    } finally {
      setBusy(false);
      setActivity("");
      sync().catch(handle);
    }
  }
  async function mutate(op: string, args: object) {
    if (submitting.current || busy) return;
    submitting.current = true;
    try {
      const basket = await api<Cart>(op, args);
      setCart(basket);
      if (op === "add_to_cart") {
        setModal(window.innerWidth <= 1050 ? "cart" : null);
        setNotice("Added to cart");
      }
    } catch (e) {
      if (
        e instanceof ServiceError &&
        ["BUDGET", "REPLACE"].includes(e.code ?? "")
      ) {
        setPermission({
          message: e.message,
          run: () => {
            setModal(null);
            void mutate(op, {
              ...args,
              [e.code === "BUDGET" ? "budget_override" : "replace_cart"]: true,
            });
          },
        });
        setModal("permission");
      } else handle(e);
    } finally {
      submitting.current = false;
    }
  }
  function add(p: Pick) {
    void mutate("add_to_cart", {
      dish_id: p.id,
      diet: onlyVeg ? "veg" : "nonveg",
    });
  }
  function show(p: Pick) {
    setDish(p);
    setModal("details");
  }
  async function review() {
    setNotice("");
    try {
      setQuote(
        await api<Quote>("preview_order", {
          budget_override: cart.over_budget,
        }),
      );
      setAck(false);
      setModal("review");
    } catch (e) {
      handle(e);
    }
  }
  async function place(method: PaymentMethod) {
    if (!quote || submitting.current) return;
    submitting.current = true;
    try {
      const receipt = await api<Order>("place_order", {
        confirmation_id: quote.confirmation_id,
        high_value_ack: ack,
        payment_method: method,
        approve_test_payment: method !== "cod",
        budget_override: quote.over_budget,
      });
      setQuote(undefined);
      await go("order/" + receipt.order_id);
      celebrate(receipt.order_id);
      await sync();
    } catch (e) {
      setModal(null);
      handle(e);
      await sync().catch(handle);
    } finally {
      submitting.current = false;
    }
  }
  async function save(p: Profile) {
    const changed = p.email !== profile?.email;
    setProfile(p);
    setModal(null);
    setVeg(false);
    setSaved([]);
    if (changed) {
      setThreads([]);
      setCart(empty);
      setMemory(undefined);
      setMessages([]);
    }
    await Promise.all([sync(), go("chat", true, false)]).catch(handle);
    setNotice(changed ? "Signed in" : "Preferences saved");
  }
  async function search(value: string, cat: string, orderBy: string) {
    const id = ++serial.current;
    setQuery(value);
    setFilter(cat);
    setSort(orderBy);
    try {
      const r = await browse(value, cat, orderBy, onlyVeg);
      if (id === serial.current) setMatches(r);
    } catch (e) {
      handle(e);
    }
  }

  if (!profile)
    return (
      <main className="startup">
        <Brand />
        {error ? (
          <>
            <span role="alert">{error}</span>
            <Button onClick={init}>Retry</Button>
          </>
        ) : (
          <div className="skeleton" />
        )}
      </main>
    );
  const settings = () => setModal("settings");
  const isOrders = view.startsWith("order");
  const side = (
    <nav className="sidebar">
      <button aria-label="Twiggy Genie home" onClick={() => go("chat")}>
        <Brand />
      </button>
      <Button className="new-chat" onClick={() => go("chat")} disabled={busy}>
        <Plus size={19} /> New chat
      </Button>
      <div className="navlist">
        <button
          className={isChat ? "selected" : ""}
          onClick={() => {
            if (isChat) setModal(null);
            else void go("chat");
          }}
        >
          <MessagesSquare /> Genie chat
        </button>
        <button
          className={!isChat && !isOrders ? "selected" : ""}
          onClick={() => go("discover")}
        >
          <Compass /> Discover
        </button>
        <button onClick={() => setModal("shortlist")}>
          <Bookmark /> Shortlist{" "}
          {saved.length > 0 && <b className="saved-count">{saved.length}</b>}
        </button>
        <button
          className={isOrders ? "selected" : ""}
          onClick={() => go("orders")}
        >
          <ReceiptText /> My orders
        </button>
      </div>
      <div className="recent">
        <h4>Recent chats</h4>
        {threads.length ? (
          threads.map((t) => (
            <button
              key={t.id}
              className={chatId === t.id && isChat ? "current" : ""}
              onClick={() => go("chat/" + t.id)}
            >
              <MessageSquare size={16} />
              <span className="ellipsis">{t.title}</span>
            </button>
          ))
        ) : (
          <span className="sub">Your conversations will appear here.</span>
        )}
      </div>
      <div className="navlist lower">
        <button onClick={() => setModal("connect")}>
          <PlugZap /> {linkedUntil ? "Assistant linked" : "Connect AI"}
          {linkedUntil > 0 && <i className="link-dot" />}
        </button>
        <button onClick={settings}>
          <Settings2 /> Preferences
        </button>
      </div>
      <button
        className="person"
        onClick={() => setModal(profile.guest ? "login" : "settings")}
      >
        <span className="avatar">{(profile.name || "G")[0].toUpperCase()}</span>
        <span className="grow min-w-0">
          <strong className="ellipsis">{profile.name || "Guest"}</strong>
          <span className="sub ellipsis">
            {profile.email || "Sign in or register"}
          </span>
        </span>
        {profile.guest ? <LogIn size={17} /> : <ChevronRight size={17} />}
      </button>
    </nav>
  );
  const basket = (
    <Basket
      cart={cart}
      profile={profile}
      mutate={mutate}
      update={setCart}
      settings={settings}
      discover={() => go("discover")}
      review={review}
    />
  );
  const prompts = [
    [
      Flame,
      "Spicy veg · ₹300",
      "Find spicy vegetarian food under ₹300 within 30 minutes, no peanuts",
    ],
    [Clock3, "Under 30 min", "Find food within 30 minutes"],
    [Languages, "Hinglish", "Bhai, ₹250 ke andar kuch spicy veg dikhao."],
    [
      Dices,
      "Surprise me",
      "Surprise me with " +
        (greeting() === "morning"
          ? "a light breakfast"
          : greeting() === "afternoon"
            ? "a spicy lunch"
            : "a quick dinner"),
    ],
  ] as const;
  const tracking = (o: Order) => (
    <Tracking
      key={o.order_id}
      initial={o}
      celebrate={celebrating === o.order_id}
      fail={fail}
      refresh={() => sync().catch(handle)}
    />
  );
  return (
    <main className="layout">
      <div className="nav-area">{side}</div>
      <section className="center">
        <header>
          <button
            aria-label="Open navigation"
            className="mobile-nav round"
            onClick={() => setModal("menu")}
          >
            <MenuIcon />
          </button>
          <button
            aria-label="Home"
            className="mobile-brand"
            onClick={() => go("chat")}
          >
            <Brand />
          </button>
          <Location city={profile.city} open={settings} />
          <button
            disabled={busy}
            className="finder-trigger"
            aria-label="Find dishes"
            aria-keyshortcuts="Control+k Meta+k"
            onClick={() => setModal("find")}
          >
            <Search size={17} />
            <span>Search dishes or restaurants</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="pocket round"
            aria-label="Open shortlist"
            onClick={() => setModal("shortlist")}
          >
            <Bookmark size={19} />
            {saved.length > 0 && <b>{saved.length}</b>}
          </button>
          <button
            role="switch"
            aria-checked={
              onlyVeg || profile.diet === "veg" || profile.diet === "jain"
            }
            disabled={
              busy ||
              ["veg", "jain"].includes(profile.diet) ||
              !!messages.length ||
              isOrders
            }
            className="veg-toggle"
            onClick={() => {
              setSaved([]);
              setVeg(!onlyVeg);
              void go(view, true, !onlyVeg);
            }}
          >
            <Leaf size={16} />
            Veg only
            <i />
          </button>
          <button
            className="mobile-cart round"
            aria-label="Open cart"
            onClick={() => setModal("cart")}
          >
            <ShoppingBag size={20} />
            {cart.items.length > 0 && <b>{cart.items.length}</b>}
          </button>
        </header>
        <div className="scroll" ref={scroll}>
          <div className="content">
            {loading ? (
              <div className="skeleton" role="status" aria-label="Loading" />
            ) : isChat ? (
              <>
                {!messages.length ? (
                  <>
                    <MealPlanner
                      key={profile.city + String(profile.budget)}
                      profile={profile}
                      greeting={greeting()}
                      busy={busy}
                      send={(text) =>
                        send((onlyVeg ? "Vegetarian only. " : "") + text)
                      }
                    />
                    <section className="suggestions">
                      <h2>Try asking Genie</h2>
                      <div>
                        {prompts.map(([Icon, label, question]) => (
                          <button
                            key={label}
                            className="prompt"
                            onClick={() =>
                              send(
                                (onlyVeg ? "Vegetarian only. " : "") + question,
                              )
                            }
                          >
                            <Icon size={17} />
                            {label}
                          </button>
                        ))}
                      </div>
                    </section>
                    <section>
                      <div className="between section-head">
                        <h2>Popular near you</h2>
                        <button className="link" onClick={() => go("discover")}>
                          View all <ChevronRight size={16} />
                        </button>
                      </div>
                      {picks.length ? (
                        <Cards
                          list={shortlist}
                          items={picks}
                          open={show}
                          add={add}
                        />
                      ) : (
                        <p>
                          No dishes match your preferences in {profile.city}.
                        </p>
                      )}
                    </section>
                    {memory?.restaurants.length ? (
                      <button
                        className="usual"
                        onClick={() => send("Find my usual")}
                      >
                        Your usual from {memory.restaurants[0]}?{" "}
                        <ArrowUpRight size={17} />
                      </button>
                    ) : null}
                  </>
                ) : (
                  <div className="messages">
                    {messages.map((m, i) =>
                      m.role === "user" ? (
                        <p className="user" key={i}>
                          {m.text}
                        </p>
                      ) : (
                        <article className="assistant" key={i}>
                          <div className="speaker">
                            <Sprout size={18} /> Genie
                          </div>
                          {m.tools && m.tools.length > 0 && (
                            <details>
                              <summary>{m.tools.length} tool calls</summary>
                              {m.tools.map((t, j) => (
                                <div className="trace" key={j}>
                                  {t.ok ? <Check size={15} /> : "×"}{" "}
                                  <code>{t.name}</code> {t.label}
                                  {Object.keys(t.result).length > 0 && " · "}
                                  {Object.entries(t.result)
                                    .map(([k, v]) => title(k) + " " + v)
                                    .join(" · ")}
                                </div>
                              ))}
                            </details>
                          )}
                          <p>{m.text}</p>
                          {m.fallback && (
                            <p className="sub">
                              Hosted model unavailable. Local language rules
                              used.
                            </p>
                          )}
                          {!!m.checks?.length && (
                            <ul
                              className="match-checks"
                              aria-label="How this order fits"
                            >
                              {m.checks.map((label) => (
                                <li key={label}>
                                  <Check
                                    size={14}
                                    strokeWidth={2.5}
                                    aria-hidden="true"
                                  />
                                  {label}
                                </li>
                              ))}
                            </ul>
                          )}
                          {m.meals && (
                            <MealOptions
                              meals={m.meals}
                              active={!busy && i === messages.length - 1}
                              send={send}
                              show={show}
                            />
                          )}
                          {m.picks && (
                            <Cards
                              items={m.picks}
                              open={show}
                              add={(item, j) => {
                                if (i === messages.length - 1)
                                  void send(
                                    "Add the " +
                                      ["first", "second", "third"][j] +
                                      " one",
                                  );
                                else show(item);
                              }}
                            />
                          )}
                          {(m.preview || m.cart) && (
                            <Review cart={(m.preview || m.cart)!} />
                          )}
                          {m.order && tracking(m.order)}
                          {m.action &&
                            i === messages.length - 1 &&
                            !busy &&
                            (m.preview &&
                            m.preview.revision !== cart.revision ? (
                              <p className="sub">
                                Your cart changed. Review it again before
                                ordering.
                              </p>
                            ) : m.preview ? (
                              <PaymentChoice
                                total={m.preview.total}
                                confirmLabel={m.action}
                                highValue={m.preview.high_value}
                                onSelect={(method) => {
                                  chatMethod.current = method;
                                }}
                                onConfirm={(method) =>
                                  send(
                                    m.action! +
                                      (method === "cod"
                                        ? ""
                                        : " with test " + method),
                                  )
                                }
                              />
                            ) : (
                              <Button
                                className="capitalize-first"
                                onClick={() => send(m.action!)}
                              >
                                {m.action}
                              </Button>
                            ))}
                        </article>
                      ),
                    )}
                    {activity && (
                      <div className="activity">
                        <LoaderCircle size={16} className="animate-spin" />
                        {activity}…
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : view === "group" ? (
              <Join />
            ) : view === "discover" ? (
              <>
                <h1>Discover</h1>
                <div className="filters">
                  <label>
                    <Search size={18} />
                    <input
                      aria-label="Search restaurants and dishes"
                      placeholder="Search restaurants and dishes"
                      value={query}
                      onChange={(e) => search(e.target.value, filter, sort)}
                    />
                  </label>
                  <select
                    aria-label="Sort by"
                    value={sort}
                    onChange={(e) => search(query, filter, e.target.value)}
                  >
                    <option value="rating">Top rated</option>
                    <option value="price">Lowest price</option>
                    <option value="eta">Fastest</option>
                    <option value="spice">Spiciest</option>
                  </select>
                </div>
                <div className="categories">
                  {[
                    "",
                    "North Indian",
                    "South Indian",
                    "Street Food",
                    "Desserts",
                    "Biryani",
                    "Chinese",
                    "Healthy",
                    "Seafood",
                  ].map((c) => (
                    <button
                      key={c}
                      className="pill"
                      aria-pressed={filter === c}
                      onClick={() => search(query, c, sort)}
                    >
                      {c || "All"}
                    </button>
                  ))}
                </div>
                {matches.length ? (
                  matches.map((m) => (
                    <RestaurantRow
                      key={m.id}
                      item={m}
                      open={() => go("restaurant/" + m.id)}
                    />
                  ))
                ) : (
                  <p>No matching restaurants. Try another search.</p>
                )}
              </>
            ) : menu ? (
              <>
                <button className="link mb-5" onClick={() => go("discover")}>
                  <ChevronLeft size={15} />
                  Discover
                </button>
                <h1>{menu.restaurant.name}</h1>
                <p className="mt-2 mb-5">
                  {menu.restaurant.cuisine} · {menu.restaurant.rating} stars ·{" "}
                  {menu.restaurant.is_open ? "Open" : "Closed"} ·{" "}
                  {menu.restaurant.open_hours}
                </p>
                {!menu.dishes.length && (
                  <p>No dishes match your preferences.</p>
                )}
                {menu.dishes.map((d) => (
                  <article key={d.id} className="row menu-row">
                    <Picture name={d.name} cuisine={menu.restaurant.cuisine} />
                    <div className="grow">
                      <strong>
                        <Veg food={d} /> {d.name}
                      </strong>
                      <Details food={d} />
                      <b>{money(d.price)}</b>
                    </div>
                    <div className="menu-actions">
                      {d.available && (
                        <SaveDish
                          list={shortlist}
                          dish={{ ...d, restaurant: menu.restaurant }}
                        />
                      )}
                      <button
                        disabled={!d.available}
                        className="add"
                        onClick={() =>
                          add({ ...d, restaurant: menu.restaurant })
                        }
                        aria-label={"Add " + d.name}
                      >
                        <Plus size={20} />
                      </button>
                    </div>
                  </article>
                ))}
              </>
            ) : view === "orders" ? (
              <>
                <h1>My orders</h1>
                {orders.length ? (
                  orders.map((o) => (
                    <button
                      className="row"
                      key={o.order_id}
                      onClick={() => go("order/" + o.order_id)}
                    >
                      <Picture cuisine={o.restaurant!.cuisine} />
                      <span className="grow">
                        <strong>{o.restaurant!.name}</strong>
                        <span className="sub capitalize">
                          {title(o.status.toLowerCase())} ·{" "}
                          {new Date(o.created * 1000).toLocaleDateString()} ·{" "}
                          {time(o.created)} · {paymentLabel(o)}
                        </span>
                      </span>
                      <b>{money(o.total)}</b>
                      <ChevronRight size={18} />
                    </button>
                  ))
                ) : (
                  <div className="no-orders">
                    <Utensils />
                    <h3>No orders yet</h3>
                    <Button onClick={() => go("discover")}>
                      Discover restaurants
                    </Button>
                  </div>
                )}
              </>
            ) : order ? (
              <>
                <button className="link mb-5" onClick={() => go("orders")}>
                  <ChevronLeft size={16} />
                  My orders
                </button>
                {tracking(order)}
              </>
            ) : null}
          </div>
        </div>
        {isChat && (
          <Composer
            busy={busy}
            send={(s) =>
              send(onlyVeg && !messages.length ? "Vegetarian only. " + s : s)
            }
            fail={fail}
            voice={voice}
            toggle={() => {
              if (!window.speechSynthesis)
                return fail("Spoken replies are unavailable in this browser.");
              window.speechSynthesis.cancel();
              setVoice(!voice);
            }}
          />
        )}
      </section>
      <div className="cart-area">{basket}</div>
      {modal && (
        <Panel
          wide={modal === "find" || modal === "shortlist"}
          title={labels[modal]}
          close={() => {
            setModal(null);
            if (
              ["/login", "/register", "/settings"].includes(location.pathname)
            )
              history.replaceState(null, "", "/");
          }}
          side={modal === "cart" ? "right" : modal === "menu" ? "left" : ""}
        >
          {modal === "find" || modal === "shortlist" ? (
            <Finder
              list={shortlist}
              city={profile.city}
              veg={onlyVeg || ["veg", "jain"].includes(profile.diet)}
              compare={modal === "shortlist"}
              change={(compare) => setModal(compare ? "shortlist" : "find")}
              add={add}
              open={show}
            />
          ) : modal === "connect" ? (
            <AssistantLink changed={setLinkedUntil} />
          ) : modal === "cart" ? (
            basket
          ) : modal === "menu" ? (
            side
          ) : modal === "details" && dish ? (
            <>
              <Picture
                cls="feature"
                name={dish.name}
                cuisine={dish.restaurant.cuisine}
              />
              <div className="between mt-4">
                <h2>{dish.name}</h2>
                <SaveDish list={shortlist} dish={dish} />
              </div>
              <button
                className="link mt-2"
                onClick={() => go("restaurant/" + dish.restaurant_id)}
              >
                {dish.restaurant.name}
                <ChevronRight size={15} />
              </button>
              <Details food={dish} />
              <Button className="w-full mt-3" onClick={() => add(dish)}>
                Add to cart · {money(dish.price)}
              </Button>
            </>
          ) : modal === "review" && quote ? (
            <>
              <Review cart={quote} />
              <p className="my-4">
                Deliver to {profile.address ? profile.address + " · " : ""}
                {profile.city}
              </p>
              {(quote.high_value || quote.over_budget) && (
                <label className="flex gap-2 mb-4">
                  <input
                    type="checkbox"
                    checked={ack}
                    onChange={(e) => setAck(e.target.checked)}
                  />
                  I acknowledge{" "}
                  {quote.high_value ? "this order above ₹2,000" : ""}{" "}
                  {quote.over_budget ? "and the one-time budget override" : ""}.
                </label>
              )}
              <PaymentChoice
                total={quote.total}
                confirmLabel={"Confirm order · " + money(quote.total)}
                disabled={(quote.high_value || quote.over_budget) && !ack}
                onConfirm={place}
              />
            </>
          ) : modal === "permission" && permission ? (
            <>
              <p>{permission.message}</p>
              <Button className="mt-5" onClick={permission.run}>
                Approve change
              </Button>
            </>
          ) : modal === "login" ||
            modal === "register" ||
            modal === "settings" ? (
            <Account
              key={modal}
              profile={profile}
              mode={modal}
              change={setModal}
              save={save}
              logout={async () => {
                try {
                  await api("logout", {});
                  history.replaceState(null, "", "/");
                  location.reload();
                } catch (e) {
                  handle(e);
                }
              }}
              memory={memory}
              forget={async () => {
                try {
                  await api("memory", undefined, "DELETE");
                  await sync();
                  setNotice("Order preferences cleared");
                } catch (e) {
                  handle(e);
                }
              }}
            />
          ) : null}
          {error && (
            <button className="alert" role="alert" onClick={() => fail("")}>
              {error} ×
            </button>
          )}
        </Panel>
      )}
      {((error && !modal) ||
        (notice && !(notice === "Saved to shortlist" && modal))) && (
        <button
          role={error ? "alert" : "status"}
          className="toast"
          onClick={() => {
            fail("");
            if (notice === "Saved to shortlist") setModal("shortlist");
            setNotice("");
          }}
        >
          <BellRing size={17} />
          {error || notice}{" "}
          {notice === "Saved to shortlist" ? " · Compare →" : " ×"}
        </button>
      )}
    </main>
  );
}
