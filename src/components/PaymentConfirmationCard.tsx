import { useState } from "react";
import { format } from "date-fns";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { VenmoLink } from "@/components/VenmoLink";
import { money, type OwedFare } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";

interface PaymentConfirmationCardProps {
  fare: OwedFare;
  userId: string;
  onConfirmed: () => void;
}

export const PaymentConfirmationCard = ({ fare, userId, onConfirmed }: PaymentConfirmationCardProps) => {
  const [confirming, setConfirming] = useState(false);

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      const { error } = await supabase.from("payment_confirmations").insert({ uber_payment_id: fare.id, user_id: userId });
      if (error && error.code !== "23505") throw error;

      // Stop the reminders, then tell the person who is waiting for the money.
      await supabase.from("payment_reminders").update({ payment_confirmed: true }).eq("uber_payment_id", fare.id).eq("user_id", userId);
      const { data: me } = await supabase.from("profiles").select("name").eq("id", userId).maybeSingle();
      await supabase.from("notifications").insert({
        user_id: fare.payerId,
        ride_id: fare.rideId,
        type: "payment_confirmed",
        title: "You were paid back",
        message: `${me?.name ?? "A rider"} says they paid you ${money(fare.share)} for ${fare.eventName}`,
        metadata: { uber_payment_id: fare.id, user_id: userId },
      });

      toast.success(`${fare.payerName} will see that you paid`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save that"));
    } finally {
      setConfirming(false);
      onConfirmed();
    }
  };

  return (
    <Card className="border-accent">
      <CardContent className="space-y-4 pt-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-semibold">
              {fare.payerName} paid the {fare.isGas ? "gas" : "fare"}
            </p>
            <p className="text-sm text-muted-foreground">
              {fare.eventName}, {format(new Date(fare.eventDate), "MMM d")}
            </p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold text-primary">{money(fare.share)}</p>
            <p className="text-xs text-muted-foreground">your share</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          {fare.venmo && (
            <Button asChild className="flex-1">
              <VenmoLink username={fare.venmo} amount={fare.share} note={`Berkeley Rides: ${fare.eventName}`}>
                Pay with Venmo
                <ExternalLink className="ml-2 h-4 w-4" aria-hidden="true" />
              </VenmoLink>
            </Button>
          )}
          <Button onClick={handleConfirm} disabled={confirming} variant={fare.venmo ? "outline" : "default"} className="flex-1">
            {confirming ? "Saving..." : "I've paid"}
          </Button>
        </div>

        {!fare.venmo && <p className="text-xs text-muted-foreground">Ask {fare.payerName} how to pay. They have not added a Venmo name.</p>}
      </CardContent>
    </Card>
  );
};
