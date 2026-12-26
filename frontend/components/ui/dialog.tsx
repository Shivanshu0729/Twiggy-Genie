import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
export function Panel({
  children,
  title,
  close,
  side = "",
  wide = false,
}: {
  children: React.ReactNode;
  title: string;
  close: () => void;
  side?: string;
  wide?: boolean;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="veil" />
        <Dialog.Content
          aria-describedby={undefined}
          className={"modal " + side + (wide ? " wide" : "")}
        >
          <Dialog.Title className={side ? "sr-only" : "section-title mb-5"}>
            {title}
          </Dialog.Title>
          <Dialog.Close className="round close" aria-label="Close">
            <X size={19} />
          </Dialog.Close>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
