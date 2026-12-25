import { forwardRef, type AnchorHTMLAttributes } from "react";
import { toast } from "sonner";
import { isDemoMode } from "@/demo/mode";

interface VenmoLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  username: string;
  amount?: number;
  note?: string;
}

/** Opens Venmo with the payment filled in. The demo stops here: its people are
 *  made up, and a Venmo account with the same name could belong to anyone. */
export const VenmoLink = forwardRef<HTMLAnchorElement, VenmoLinkProps>(({ username, amount, note, ...props }, ref) => {
  const query = amount ? `?${new URLSearchParams({ txn: "pay", amount: amount.toFixed(2), note: note ?? "Berkeley Rides" })}` : "";
  const demo = isDemoMode();
  return (
    <a
      ref={ref}
      href={demo ? "#venmo" : `https://venmo.com/${encodeURIComponent(username.replace(/^@/, ""))}${query}`}
      target={demo ? undefined : "_blank"}
      rel="noopener noreferrer"
      onClick={(event) => {
        if (!demo) return;
        event.preventDefault();
        toast.info(`On the live site this opens Venmo${amount ? ` with $${amount.toFixed(2)} filled in` : ""}. The demo never touches money.`);
      }}
      {...props}
    />
  );
});
VenmoLink.displayName = "VenmoLink";
