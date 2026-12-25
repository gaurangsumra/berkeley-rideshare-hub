import { format } from "date-fns";
import type { QueryData } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export const RIDESHARE = "Rideshare (Uber/Lyft)";
export const CARPOOL = "Carpool (Student Driver)";

export interface Rider {
  id: string;
  name: string;
  photo: string | null;
  program: string | null;
  role: string | null;
  status: string | null;
}

export interface Ride {
  id: string;
  event_id: string;
  departure_time: string;
  travel_mode: string;
  meeting_point: string | null;
  capacity: number;
  min_capacity: number;
  created_by: string;
  riders: Rider[];
}

export const isCarpool = (ride: Pick<Ride, "travel_mode">) => ride.travel_mode === CARPOOL;
export const hasLeft = (ride: Pick<Ride, "departure_time">) => Date.parse(ride.departure_time) < Date.now();
export const initials = (name: string) => name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase();
export const money = (amount: number) => `$${amount.toFixed(2)}`;

export const seatsLabel = (ride: Ride) => {
  const left = ride.capacity - ride.riders.length;
  return left <= 0 ? "Full" : `${left} ${left === 1 ? "seat" : "seats"} left`;
};

// ------------------------------------------------------------------- loading --

const RIDE =
  "id, event_id, departure_time, travel_mode, meeting_point, capacity, min_capacity, created_by, ride_members(user_id, role, status, created_at, profiles:user_id(name, photo, program))";

const rideQuery = () => supabase.from("ride_groups").select(RIDE);
type RideRow = QueryData<ReturnType<typeof rideQuery>>[number];

const toRide = ({ ride_members, ...ride }: RideRow): Ride => ({
  ...ride,
  capacity: ride.capacity ?? 4,
  min_capacity: ride.min_capacity ?? 1,
  riders: [...ride_members]
    .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))
    .map((m) => ({
      id: m.user_id,
      name: m.profiles?.name ?? "Student",
      photo: m.profiles?.photo ?? null,
      program: m.profiles?.program ?? null,
      role: m.role,
      status: m.status,
    })),
});

/** An event, its rides, and the people who said they are going but have no ride. */
export async function fetchEvent(eventId: string) {
  const [event, rides, access] = await Promise.all([
    supabase.from("events").select("id, name, date_time, destination, city, description, created_by").eq("id", eventId).maybeSingle(),
    rideQuery().eq("event_id", eventId).order("departure_time"),
    supabase.from("event_access").select("profiles:user_id(id, name, photo, program)").eq("event_id", eventId),
  ]);
  if (event.error) throw event.error;
  if (rides.error) throw rides.error;
  if (!event.data) return null;

  const all = rides.data.map(toRide);
  const riding = new Set(all.flatMap((ride) => ride.riders.map((r) => r.id)));
  const waiting = new Map((access.data ?? []).flatMap(({ profiles }) => (profiles && !riding.has(profiles.id) ? [[profiles.id, profiles]] : [])));
  return { event: event.data, rides: all, waiting: [...waiting.values()] };
}

/** Who splits a fare: the people confirmed as having come, or else everyone who joined. */
const splitBetween = (members: { user_id: string; status: string | null }[], completions: { user_id: string }[]) => {
  const came = completions.map((c) => c.user_id);
  return came.length > 0 ? came : members.filter((m) => m.status === "joined").map((m) => m.user_id);
};

export async function fetchRide(rideId: string) {
  const { data, error } = await supabase
    .from("ride_groups")
    .select(
      `${RIDE}, events(id, name, date_time, destination, city), ride_completions(user_id), uber_payments(id, amount, payer_user_id, payment_confirmations(user_id))`
    )
    .eq("id", rideId)
    .maybeSingle();
  if (error) throw error;
  if (!data?.events) return null;

  const { events: event, ride_completions, uber_payments, ...row } = data;
  const sharing = splitBetween(row.ride_members, ride_completions);
  return {
    ride: toRide(row),
    event,
    fares: uber_payments.map((p) => ({
      id: p.id,
      amount: Number(p.amount ?? 0),
      payerId: p.payer_user_id,
      share: Number(p.amount ?? 0) / Math.max(1, sharing.length),
      owing: sharing.filter((id) => id !== p.payer_user_id && !p.payment_confirmations.some((c) => c.user_id === id)),
    })),
  };
}

export async function fetchMyRides(userId: string) {
  const { data, error } = await supabase
    .from("ride_members")
    .select(
      "ride_groups!inner(id, departure_time, travel_mode, meeting_point, ride_members(user_id, role, profiles:user_id(name)), events!inner(name, destination, city, date_time))"
    )
    .eq("user_id", userId)
    .eq("status", "joined");
  if (error) throw error;

  const rides = data
    .map(({ ride_groups: ride }) => ({ ...ride, driver: ride.ride_members.find((m) => m.role === "driver")?.profiles?.name }))
    .sort((a, b) => Date.parse(a.departure_time) - Date.parse(b.departure_time));
  // A ride stays "upcoming" until the event starts, so the chat is easy to find on the way.
  const isOver = (ride: (typeof rides)[number]) => Math.max(Date.parse(ride.departure_time), Date.parse(ride.events.date_time)) < Date.now();
  return { upcoming: rides.filter((r) => !isOver(r)), past: rides.filter(isOver).reverse() };
}
export type MyRide = Awaited<ReturnType<typeof fetchMyRides>>["upcoming"][number];

/** Fares other people paid that this user still has to pay back. */
export async function fetchOwed(userId: string) {
  const { data, error } = await supabase
    .from("uber_payments")
    .select(
      "id, amount, payer_user_id, payer_venmo_username, cost_type, ride_id, profiles!uber_payments_payer_user_id_fkey(name, venmo_username), payment_confirmations(user_id), ride_groups!inner(events!inner(name, date_time), mine:ride_members!inner(user_id), ride_members(user_id, status), ride_completions(user_id))"
    )
    .eq("ride_groups.mine.user_id", userId)
    .neq("payer_user_id", userId);
  if (error) throw error;

  return data.flatMap((p) => {
    const sharing = splitBetween(p.ride_groups.ride_members, p.ride_groups.ride_completions);
    const settled = p.payment_confirmations.some((c) => c.user_id === userId);
    if (settled || !sharing.includes(userId)) return [];
    return [{
      id: p.id,
      rideId: p.ride_id,
      share: Number(p.amount ?? 0) / sharing.length,
      isGas: p.cost_type === "gas",
      payerId: p.payer_user_id,
      payerName: p.profiles?.name ?? "the person who paid",
      venmo: p.payer_venmo_username ?? p.profiles?.venmo_username ?? null,
      eventName: p.ride_groups.events.name,
      eventDate: p.ride_groups.events.date_time,
    }];
  });
}
export type OwedFare = Awaited<ReturnType<typeof fetchOwed>>[number];

// -------------------------------------------------------- telling the others --

type NoticeType = Database["public"]["Enums"]["notification_type"];

/** Puts a notice in the bell of everyone else in the ride. Only people in a
 *  ride may do this, so call it after joining and before leaving. */
export async function tellRiders(rideId: string, senderId: string, notice: { type: NoticeType; title: string; message: string }) {
  const { data } = await supabase.from("ride_members").select("user_id").eq("ride_id", rideId).neq("user_id", senderId);
  if (!data?.length) return;
  await supabase.from("notifications").insert(data.map((m) => ({ ...notice, user_id: m.user_id, ride_id: rideId })));
}

type Email =
  | { type: "member_joined" | "member_left" | "ride_deleted" | "ride_updated" | "meeting_point_changed" | "payment_request" }
  | { type: "new_chat_message"; messageId: string };

/** Emails everyone else in the ride. The server decides who they are and what
 *  it says. Email is an extra on top of the bell, so a failure is not shown. */
export async function emailRiders(rideId: string, email: Email) {
  await supabase.functions.invoke("send-ride-notification", { body: { rideId, ...email } });
}

const nameOf = async (userId: string) => {
  const { data } = await supabase.from("profiles").select("name").eq("id", userId).maybeSingle();
  return data?.name ?? "Someone";
};

// ------------------------------------------------------------------- actions --

export async function joinRide(ride: Ride, userId: string) {
  const { data: others, error: lookupError } = await supabase
    .from("ride_members")
    .select("ride_id, ride_groups!inner(event_id, departure_time)")
    .eq("user_id", userId)
    .eq("status", "joined")
    .eq("ride_groups.event_id", ride.event_id)
    .neq("ride_id", ride.id);
  if (lookupError) throw lookupError;
  if (others.length > 0) {
    const time = format(new Date(others[0].ride_groups.departure_time), "h:mm a");
    throw new Error(`You're already in the ${time} ride to this event. Leave that one first.`);
  }

  const membership = { status: "joined", role: isCarpool(ride) ? "rider" : null };
  const invited = ride.riders.some((r) => r.id === userId);
  const { error } = invited
    ? await supabase.from("ride_members").update(membership).eq("ride_id", ride.id).eq("user_id", userId)
    : await supabase.from("ride_members").insert({ ...membership, ride_id: ride.id, user_id: userId });
  if (error) throw error.code === "23505" ? new Error("You're already in this ride.") : error;

  const name = await nameOf(userId);
  const taken = ride.riders.length + (invited ? 0 : 1);
  await tellRiders(ride.id, userId, { type: "member_joined", title: "New member joined", message: `${name} joined your ride group` });
  if (taken === ride.capacity - 1) {
    await tellRiders(ride.id, userId, { type: "group_ready", title: "Ride group almost full!", message: `Your ride group is ${taken}/${ride.capacity} full` });
  }
  emailRiders(ride.id, { type: "member_joined" });
}

export async function leaveRide(rideId: string, userId: string) {
  const name = await nameOf(userId);
  await tellRiders(rideId, userId, { type: "member_left", title: "Member left your ride", message: `${name} left your ride group` });
  await emailRiders(rideId, { type: "member_left" });
  // Their preferred meeting point should not count once they are gone.
  await supabase.from("meeting_votes").delete().eq("ride_id", rideId).eq("user_id", userId);
  const { error } = await supabase.from("ride_members").delete().eq("ride_id", rideId).eq("user_id", userId);
  if (error) throw error;
}

/** Deletes the ride. The database puts a notice in everyone's bell. */
export async function cancelRide(rideId: string) {
  await emailRiders(rideId, { type: "ride_deleted" });
  const { data, error } = await supabase.from("ride_groups").delete().eq("id", rideId).select("id");
  if (error) throw error;
  if (data.length === 0) throw new Error("Only the person who offered this ride can cancel it.");
}
