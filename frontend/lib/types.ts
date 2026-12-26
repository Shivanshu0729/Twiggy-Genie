export const cities = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
];
export const diets = {
  nonveg: "All dishes",
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
};
export const allergens = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
];
export type Profile = {
  name: string;
  email: string | null;
  guest: boolean;
  diet: keyof typeof diets;
  allergens: string[];
  city: string;
  address: string;
  budget: number | null;
  lat: number | null;
  lng: number | null;
};
export type Memory = {
  dishes: string[];
  restaurants: string[];
  cuisines: string[];
  average_total: number;
  average_spice: number;
};
export type Restaurant = {
  id: string;
  name: string;
  rating: number;
  cuisine: string;
  city: string;
  is_open: boolean;
  open_hours: string;
  price_band: number;
};
export type Food = {
  id: string;
  name: string;
  restaurant_id: string;
  rating: number;
  veg_type: string;
  jain_friendly: boolean;
  price: number;
  eta_minutes: number;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
  available: boolean;
};
export type Pick = Food & { restaurant: Restaurant };
export type Match = Restaurant & { dishes: Food[] };
export type Menu = { restaurant: Restaurant; dishes: Food[] };
export type Cart = {
  restaurant: Restaurant | null;
  items: (Food & { quantity: number; subtotal: number })[];
  total: number;
  eta_minutes: number;
  high_value: boolean;
  over_budget: boolean;
  revision: number;
};
export type PaymentMethod = "cod" | "upi" | "card";
export type DeliveryRoute = {
  pickup: [number, number];
  destination: [number, number];
  approximate: boolean;
  approximate_pickup: boolean;
  distance_m: number | null;
  source: "off" | "waiting" | "connected" | "stale" | "live";
  rider: { lat: number; lng: number; accuracy: number; updated: number } | null;
};
export type Order = Cart & {
  payment_method: PaymentMethod;
  payment_status:
    "DUE_ON_DELIVERY" | "SIMULATED_PAID" | "SIMULATED_REFUND" | "VOID";
  payment_reference: string | null;
  order_id: string;
  status: string;
  created: number;
  arrival: number;
  cancellable: boolean;
};
export type Quote = Cart & { confirmation_id: string; expires_at: number };
export type Tool = {
  name: string;
  label: string;
  ok: boolean;
  result: Record<string, number | string>;
};
export type Meal = {
  wins: ("price" | "eta" | "rating")[];
  restaurant: Restaurant;
  dishes: Food[];
  shares: number[];
  total: number;
  eta_minutes: number;
  average_rating: number;
};
export type Message = {
  meals?: Meal[];
  role: "user" | "assistant";
  text: string;
  kind?: string;
  preview?: Cart;
  checks?: string[];
  cart?: Cart;
  tools?: Tool[];
  action?: string;
  picks?: Pick[];
  order?: Order;
  fallback?: boolean;
};
export type Thread = { id: string; title: string };
export class ServiceError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}
export async function api<T>(
  name: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const res = await fetch("/api/" + name, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const obj = await res.json().catch(() => null);
  if (!res.ok || !obj)
    throw new ServiceError(
      obj?.message || "Service unavailable. Please try again.",
      obj?.code,
    );
  return obj;
}
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export const title = (s: string) => s.replaceAll("_", " ");
export const time = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
export function photo(cuisine: string, name = "") {
  const product = name.toLowerCase();
  if (product.includes("paneer")) return "paneer";
  if (product.includes("dosa")) return "dosa";
  if (product.includes("chicken") && !product.includes("biryani"))
    return "chicken";
  if (product.includes("rice")) return "rice";
  return (
    (
      {
        "North Indian": "curry",
        "South Indian": "dosa",
        Seafood: "fish",
        Biryani: "rice",
        Desserts: "jamun",
        Healthy: "salad",
        "Street Food": "street",
        Chinese: "noodles",
      } as Record<string, string>
    )[cuisine] || "thali"
  );
}
