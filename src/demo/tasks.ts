import { useEffect, useState } from "react";
import { db } from "./client";
import type { Row } from "./engine";
import { VISITOR_ID } from "./seed";

// The short tour. A step is ticked when the visitor has done it, judged from
// the rows they created, so any route through the app counts.

const seeded = (row: Row) => /^[0-9a-f]{8}-0000-4000-8000-/.test(row.id);
const mine = (table: string, column: string) => db.rows(table).filter((r) => r[column] === VISITOR_ID && !seeded(r));

const event = (name: string) => db.rows("events").find((e) => e.name === name);
const eventPage = (name: string) => (event(name) ? `/events/${event(name)!.id}` : "/events");
const myGalaRide = () => {
  const gala = event("Consulting Club Gala");
  return db.rows("ride_groups").find((r) => r.event_id === gala?.id
    && db.rows("ride_members").some((m) => m.ride_id === r.id && m.user_id === VISITOR_ID));
};

export interface DemoTask {
  id: string;
  title: string;
  detail: string;
  to: () => string;
  done: () => boolean;
}

export const TASKS: DemoTask[] = [
  {
    id: "vote",
    title: "Break the tie on a meeting point",
    detail: "Your gala group is split between two spots. Vote.",
    to: () => (myGalaRide() ? `/rides/${myGalaRide()!.id}` : "/my-rides"),
    done: () => mine("meeting_votes", "user_id").length > 0,
  },
  {
    id: "chat",
    title: "Message your group",
    detail: "Ask them anything. They answer.",
    to: () => (myGalaRide() ? `/rides/${myGalaRide()!.id}?openChat=true` : "/my-rides"),
    done: () => mine("ride_group_messages", "user_id").length > 0,
  },
  {
    id: "join",
    title: "Join a ride",
    detail: "Dumpling Night has two seats left.",
    to: () => eventPage("Dumpling Night"),
    done: () => {
      const own = new Set(db.rows("ride_groups").filter((r) => r.created_by === VISITOR_ID).map((r) => r.id));
      return mine("ride_members", "user_id").some((m) => !own.has(m.ride_id));
    },
  },
  {
    id: "create",
    title: "Offer a ride",
    detail: "Three students need to get to Palo Alto. Watch who joins.",
    to: () => eventPage("Case Competition Finals"),
    done: () => mine("ride_groups", "created_by").length > 0,
  },
  {
    id: "settle",
    title: "Settle what you owe",
    detail: "Jordan paid for Jazz Night. Your share is waiting.",
    to: () => "/my-rides",
    done: () => mine("payment_confirmations", "user_id").length > 0,
  },
  {
    id: "admin",
    title: "Open the admin dashboard",
    detail: "Growth, payments and an AI read of the funnel.",
    to: () => "/admin",
    done: () => false, // the bar marks it when the page opens
  },
];

export const markSeen = (id: string) => {
  if (!db.rows("demo_progress").some((r) => r.id === id)) db.insert("demo_progress", { id });
};
export const hasSeen = (id: string) => db.rows("demo_progress").some((r) => r.id === id);

// A step stays ticked once done, even if the visitor then undoes it.
const check = (task: DemoTask) => {
  if (!hasSeen(task.id) && task.done()) markSeen(task.id);
  return hasSeen(task.id);
};

export function useDemoProgress() {
  const read = () => TASKS.map((task) => ({ task, done: check(task) }));
  const [steps, setSteps] = useState(read);
  useEffect(() => db.onChange(() => setSteps(read())), []);
  return { steps, completed: steps.filter((s) => s.done).length, total: steps.length };
}
