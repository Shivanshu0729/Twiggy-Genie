import { useId, useState, type CSSProperties } from "react";
import {
  Banknote,
  Check,
  CreditCard,
  Smartphone,
  ShieldCheck,
  PartyPopper,
} from "lucide-react";
import { money, type Order, type PaymentMethod } from "@/lib/types";
import { Button } from "./ui/button";

const methods = {
  cod: {
    label: "Cash on delivery",
    icon: Banknote,
    detail: "Pay when your food arrives",
  },
  upi: { label: "UPI", icon: Smartphone, detail: "Test UPI account" },
  card: {
    label: "Credit or debit card",
    icon: CreditCard,
    detail: "Test card •••• 4242",
  },
};
const statuses = {
  DUE_ON_DELIVERY: "Due on delivery",
  SIMULATED_PAID: "Paid · Test",
  SIMULATED_REFUND: "Refunded · Test",
  VOID: "Nothing due",
};
export function paymentLabel(o: Order) {
  return methods[o.payment_method ?? "cod"].label;
}

export function PaymentReceipt({ order }: { order: Order }) {
  const Icon = methods[order.payment_method ?? "cod"].icon;
  return (
    <div className="payment-receipt">
      <Icon size={21} />
      <div className="grow">
        <strong>{paymentLabel(order)}</strong>
        {order.payment_reference && (
          <span className="sub">{order.payment_reference}</span>
        )}
      </div>
      <b>{statuses[order.payment_status] ?? "Check My orders"}</b>
    </div>
  );
}

export function PaymentChoice({
  total,
  confirmLabel,
  onConfirm,
  disabled = false,
  highValue = false,
  onSelect,
}: {
  total: number;
  confirmLabel: string;
  onConfirm: (method: PaymentMethod) => Promise<void>;
  disabled?: boolean;
  highValue?: boolean;
  onSelect?: (method: PaymentMethod) => void;
}) {
  const group = useId();
  const [method, select] = useState<PaymentMethod>("cod");
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [ack, setAck] = useState(false);
  const choice = methods[method];
  const Icon = choice.icon;
  async function submit() {
    if (pending || disabled) return;
    if (method !== "cod" && !review) {
      setReview(true);
      return;
    }
    setPending(true);
    try {
      await onConfirm(method);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="checkout">
      {review ? (
        <div className="approval" aria-live="polite">
          <div className="between">
            <b>Test payment</b>
            <button
              className="link"
              disabled={pending}
              onClick={() => setReview(false)}
            >
              Change method
            </button>
          </div>
          <div className="payment-receipt">
            <Icon size={23} />
            <strong className="grow">{choice.detail}</strong>
            <strong>{money(total)}</strong>
          </div>
          {highValue && (
            <label className="flex gap-2">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              I acknowledge this order above ₹2,000.
            </label>
          )}
          <p>Approve to place this order. No money will be charged.</p>
        </div>
      ) : (
        <fieldset className="pay-methods" disabled={pending}>
          <legend>Payment method</legend>
          {(Object.keys(methods) as PaymentMethod[]).map((id) => {
            const item = methods[id],
              Symbol = item.icon;
            return (
              <label key={id}>
                <Symbol size={21} />
                <span className="grow">{item.label}</span>
                {id !== "cod" && <small>Test</small>}
                <input
                  type="radio"
                  name={group}
                  checked={method === id}
                  onChange={() => {
                    select(id);
                    onSelect?.(id);
                  }}
                />
              </label>
            );
          })}
        </fieldset>
      )}
      {!review && (
        <div className="pay-note">
          <ShieldCheck size={16} />
          Demo checkout. No real charges or banking details.
        </div>
      )}
      <Button
        className="w-full capitalize-first"
        onClick={submit}
        disabled={disabled || pending || (highValue && review && !ack)}
      >
        {pending
          ? "Placing your order…"
          : method === "cod"
            ? confirmLabel
            : review
              ? "Approve test payment · " + money(total)
              : "Continue with " +
                (method === "upi" ? "UPI" : "card") +
                " · " +
                money(total)}
      </Button>
    </section>
  );
}

export function Celebration() {
  return (
    <div className="celebrate" role="status">
      <span className="success-check">
        <Check size={28} strokeWidth={3} />
      </span>
      <div>
        <h2>Order placed!</h2>
        <p>Thanks for ordering with Twiggy Genie.</p>
      </div>
      <PartyPopper size={26} aria-hidden />
      <div className="confetti" aria-hidden>
        {Array.from({ length: 52 }, (_, i) => (
          <i
            key={i}
            style={
              {
                left: ((i * 37) % 100) + "%",
                backgroundColor: [
                  "#f45b21",
                  "#00a56f",
                  "#ffbd27",
                  "#7562df",
                  "#f776a9",
                ][i % 5],
                animationDelay: ((i * 17) % 51) / 100 + "s",
                "--drift": ((i * 41) % 160) - 80 + "px",
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  );
}
