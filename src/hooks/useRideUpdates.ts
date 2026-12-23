import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

type Watch = { rideId: string } | { eventId: string } | { userId: string };

/** Runs `refresh` when something on the open page changes for someone else: a
 *  rider joins, leaves or pays, a ride is edited, or its meeting point moves. */
export function useRideUpdates(watch: Watch, refresh: () => void) {
  const latest = useRef(refresh);
  latest.current = refresh;
  const [[kind, id]] = Object.entries(watch);

  useEffect(() => {
    if (!id) return;
    // What to listen to, and on which column. No column: any row the user may see.
    const tables: [table: string, column?: string][] =
      kind === "rideId"
        ? [["ride_groups", "id"], ["ride_members", "ride_id"], ["uber_payments", "ride_id"], ["payment_confirmations"]]
        : kind === "eventId"
          ? [["ride_groups", "event_id"], ["ride_members"]]
          : [["ride_members", "user_id"], ["uber_payments"], ["payment_confirmations", "user_id"]];

    const channel = supabase.channel(`${kind}-${id}`);
    for (const [table, column] of tables) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, ...(column && { filter: `${column}=eq.${id}` }) },
        () => latest.current()
      );
    }
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [kind, id]);
}
