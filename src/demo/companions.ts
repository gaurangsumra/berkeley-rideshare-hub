import type { Database, Row } from "./engine";
import { personId, VISITOR_ID } from "./seed";

// The other (made-up) students react to what the visitor does, so chat, votes
// and new rides behave as they would with people on the other side.

const REPLIES: [RegExp, string[]][] = [
  [/late|delay|minutes/i, ["No stress, we'll wait.", "All good. Text when you're close."]],
  [/where|meet|courtyard|bart|clark/i, ["Works for me. See you there.", "Perfect, that's two minutes from my place."]],
  [/pay|venmo|split|cost|\$/i, ["I'll put the fare in the app after the ride.", "Last time it came to about $12 each."]],
  [/bag|luggage|ski|space|room/i, ["One big bag each and we're fine.", "There's room, bring it."]],
  [/\?$/, ["Yes, that works.", "Good question. I think so!"]],
  [/thank|great|awesome|perfect|nice/i, ["Anytime!", "See you soon."]],
];
const DEFAULT_REPLIES = ["Sounds good!", "Got it, thanks.", "Great, see you then."];

export function startCompanions(db: Database) {
  const wait = (ms: number, action: () => void) => window.setTimeout(action, ms);
  const find = (table: string, id: string) => db.rows(table).find((r) => r.id === id);
  const others = (rideId: string): string[] =>
    db.rows("ride_members").filter((m) => m.ride_id === rideId && m.user_id !== VISITOR_ID && m.status === "joined").map((m) => m.user_id);
  const nameOf = (id: string) => find("profiles", id)?.name ?? "A student";
  const say = (rideId: string, userId: string, message: string) => {
    if (find("ride_groups", rideId)) db.insert("ride_group_messages", { ride_id: rideId, user_id: userId, message });
  };
  const notify = (row: Row) => db.insert("notifications", { user_id: VISITOR_ID, ...row });

  const replyTo = (message: Row) => {
    const crew = others(message.ride_id);
    if (!crew.length) return;
    const lines = REPLIES.find(([pattern]) => pattern.test(message.message))?.[1] ?? DEFAULT_REPLIES;
    const turn = db.rows("ride_group_messages").filter((m) => m.ride_id === message.ride_id && m.user_id === VISITOR_ID).length;
    wait(1600, () => say(message.ride_id, crew[turn % crew.length], lines[turn % lines.length]));
  };

  const welcome = (membership: Row) => {
    const crew = others(membership.ride_id);
    if (!crew.length) return;
    wait(2200, () => {
      say(membership.ride_id, crew[0], "Welcome aboard, Sam!");
      notify({ ride_id: membership.ride_id, type: "new_message", title: "New message", message: `${nameOf(crew[0])}: Welcome aboard, Sam!` });
    });
  };

  /** Students who said they are going and have no ride yet, then a few others. */
  const lookingForARide = (eventId: string) => {
    const riding = new Set(db.rows("ride_members").filter((m) => find("ride_groups", m.ride_id)?.event_id === eventId).map((m) => m.user_id));
    const waiting = db.rows("event_access").filter((a) => a.event_id === eventId).map((a) => a.user_id);
    return [...waiting, ...["Tunde Adeyemi", "Camila Torres", "Anika Shah"].map(personId)].filter((id) => id !== VISITOR_ID && !riding.has(id));
  };
  const isCarpool = (ride: Row) => ride.travel_mode.startsWith("Carpool");

  const joinNewRide = (ride: Row) => {
    // The screen adds the visitor and any invited people right after the ride.
    wait(500, () => lookingForARide(ride.event_id).slice(0, 2).forEach((userId, i) => wait(4500 + i * 6000, () => {
      const current = find("ride_groups", ride.id);
      const seated = db.rows("ride_members").filter((m) => m.ride_id === ride.id);
      if (!current || seated.length >= current.capacity || seated.some((m) => m.user_id === userId)) return;
      db.insert("ride_members", { ride_id: ride.id, user_id: userId, status: "joined", role: isCarpool(ride) ? "rider" : null });
      notify({ ride_id: ride.id, type: "member_joined", title: "New member joined", message: `${nameOf(userId)} joined your ride group` });
      if (i === 0) say(ride.id, userId, "Thanks for setting this up! Haas Courtyard works for me.");
    })));
  };

  const acceptInvite = (membership: Row) => {
    const position = db.rows("ride_members").filter((m) => m.ride_id === membership.ride_id && m.status === "invited").length;
    wait(3000 + position * 3000, () => {
      const row = find("ride_members", membership.id);
      const ride = find("ride_groups", membership.ride_id);
      if (!row || !ride) return;
      db.update("ride_members", row, { status: "joined", role: isCarpool(ride) ? "rider" : null });
      notify({ ride_id: ride.id, type: "member_joined", title: "Invite accepted", message: `${nameOf(row.user_id)} joined your ride group` });
    });
  };

  const settleTie = (vote: Row) => wait(1800, () => {
    const spot = find("ride_groups", vote.ride_id)?.meeting_point;
    const crew = others(vote.ride_id);
    if (crew.length && spot === vote.vote_option) say(vote.ride_id, crew[0], `${spot} it is. Thanks, Sam!`);
  });

  /** Everyone but one person pays the visitor back within seconds. */
  const payBack = (payment: Row) => {
    const debtors = others(payment.ride_id);
    const paying = debtors.length > 1 ? debtors.slice(0, -1) : debtors;
    const share = payment.amount / (debtors.length + 1);
    paying.forEach((userId, i) => wait(4000 + i * 4000, () => {
      if (!find("uber_payments", payment.id)) return;
      db.insert("payment_confirmations", { uber_payment_id: payment.id, user_id: userId });
      notify({ ride_id: payment.ride_id, type: "payment_confirmed", title: "You were paid back", message: `${nameOf(userId)} says they paid you $${share.toFixed(2)}` });
    }));
  };

  db.onChange(({ eventType, table, new: row }) => {
    if (eventType !== "INSERT") return;
    const byVisitor = [row.user_id, row.created_by, row.payer_user_id].includes(VISITOR_ID);
    if (table === "ride_group_messages" && byVisitor) replyTo(row);
    if (table === "ride_members" && byVisitor) welcome(row);
    if (table === "ride_members" && row.status === "invited") acceptInvite(row);
    if (table === "ride_groups" && byVisitor) joinNewRide(row);
    if (table === "meeting_votes" && byVisitor) settleTie(row);
    if (table === "uber_payments" && byVisitor) payBack(row);
  });
}
