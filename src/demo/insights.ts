import type { Database } from "./engine";

// What the admin "AI Insights" tab shows in the demo. The live site sends its
// funnel to Claude; here the numbers come from the demo data and the text is
// written in advance, so no key or server is involved. The summary says so.

export function sampleInsights(db: Database) {
  const ids = (table: string, column: string) => new Set(db.rows(table).map((r) => r[column]));
  const completedRides = ids("ride_completions", "ride_id");
  const riders = ids("ride_members", "user_id");
  const finishers = new Set(db.rows("ride_members").filter((m) => completedRides.has(m.ride_id)).map((m) => m.user_id));
  const payers = new Set([...ids("uber_payments", "payer_user_id"), ...ids("payment_confirmations", "user_id")]);
  const interested = ids("event_interests", "user_id");
  const signedUp = db.rows("profiles").length;

  const now = Date.now();
  const upcoming = db.rows("ride_groups").filter((r) => Date.parse(r.departure_time) > now);
  const seats = upcoming.reduce((sum, r) => sum + (r.capacity ?? 0), 0);
  const filled = db.rows("ride_members").filter((m) => upcoming.some((r) => r.id === m.ride_id)).length;
  const invites = db.rows("ride_invites");
  const usedInvites = invites.filter((i) => i.use_count > 0).length;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

  return {
    metrics: {
      generated_at: new Date().toISOString(),
      funnel: {
        signed_up: signedUp,
        expressed_event_interest: interested.size,
        joined_a_ride: riders.size,
        completed_a_ride: finishers.size,
        participated_in_payment: payers.size,
      },
    },
    insights: {
      funnel_health: "moderate",
      summary:
        `Sample analysis of the demo data. The live site sends these numbers to Claude and gets a fresh answer. ` +
        `${pct(riders.size, signedUp)}% of sign-ups have joined a ride, and riders tend to come back. ` +
        `The weak spot is supply: ${seats - filled} of ${seats} seats on upcoming rides are still empty.`,
      insights: [
        {
          title: "Seats go empty even when people want a ride",
          category: "activation",
          severity: "high",
          finding: `${filled} of ${seats} seats on upcoming rides are taken (${pct(filled, seats)}%), while ${interested.size - riders.size > 0 ? interested.size - riders.size : "several"} people have marked interest in an event and never joined a ride.`,
          experiment: {
            name: "Nudge interested students to an open seat",
            description: "When a student marks interest in an event that has a ride with space, show the ride and a one-tap Join button on the spot.",
            success_metric: "Share of interested students who join a ride within 48 hours",
            effort: "low",
          },
          expected_impact: "Fills existing rides before asking anyone to create new ones.",
        },
        {
          title: "Invites work when they are used",
          category: "virality",
          severity: "medium",
          finding: `${usedInvites} of ${invites.length} invite links were used (${pct(usedInvites, invites.length)}%). Few riders send one.`,
          experiment: {
            name: "Ask for an invite when a ride has one seat left",
            description: "Prompt the group to share a link as soon as a single seat remains, with the message already written.",
            success_metric: "Invite links created per ride",
            effort: "low",
          },
          expected_impact: "Turns nearly full rides into full rides and brings in new riders.",
        },
        {
          title: "Settling up lags the ride",
          category: "monetization",
          severity: "low",
          finding: `${payers.size} riders have paid or confirmed a payment, against ${finishers.size} who completed a ride.`,
          experiment: {
            name: "Ask for the fare in the attendance check",
            description: "Combine both questions in one screen after the ride instead of two separate prompts.",
            success_metric: "Median time from arrival to all shares paid",
            effort: "medium",
          },
          expected_impact: "Fewer reminders and quicker repayment for whoever booked.",
        },
      ],
    },
  };
}
