import { Bookmark } from "lucide-react";
import type { Pick } from "@/lib/types";
export type Shortlist = { items: Pick[]; toggle: (dish: Pick) => void };
export const limit = 3;
export function SaveDish({ dish, list }: { dish: Pick; list: Shortlist }) {
  const saved = list.items.some((it) => it.id === dish.id);
  const label = saved
    ? "Remove " + dish.name + " from shortlist"
    : "Shortlist " + dish.name;
  return (
    <button
      className="save-dish round"
      onClick={() => list.toggle(dish)}
      aria-pressed={saved}
      aria-label={label}
      title={label}
    >
      <Bookmark size={17} fill={saved ? "currentColor" : "none"} />
    </button>
  );
}
