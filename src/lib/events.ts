import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isDemoMode } from "@/demo/mode";
import type { HaasEvent, UpcomingEvent } from "@/types/event";

const HOUR = 60 * 60 * 1000;

/** Live calendar first, the snapshot bundled at build time if that fails. */
async function fetchHaasEvents(): Promise<HaasEvent[]> {
  if (isDemoMode()) return [];
  try {
    const response = await fetch("/.netlify/functions/haas-events", { signal: AbortSignal.timeout(8000) });
    if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
      return await response.json();
    }
  } catch {
    // offline or slow: use the snapshot
  }
  const { default: snapshot } = await import("@/data/haas-events.json");
  return snapshot as HaasEvent[];
}

const haasEventsQuery = {
  queryKey: ["haas-events"],
  queryFn: fetchHaasEvents,
  staleTime: HOUR,
};

export const useHaasEvents = () => useQuery(haasEventsQuery);

const sameEvent = (a: { title: string; startDate: string }, b: { title: string; startDate: string }) =>
  a.title.trim().toLowerCase() === b.title.trim().toLowerCase() && Date.parse(a.startDate) === Date.parse(b.startDate);

/** Events that live in the app: imported, added by hand, or created with a ride. */
async function fetchRideEvents(userId: string): Promise<UpcomingEvent[]> {
  const { data, error } = await supabase
    .from("events")
    .select("id, name, destination, city, date_time, description, ride_groups(id, capacity, ride_members(user_id, status))")
    .gte("date_time", new Date().toISOString())
    .order("date_time", { ascending: true });
  if (error) throw error;

  return (data ?? []).map((event) => {
    const joined = event.ride_groups.map((ride) => ride.ride_members.filter((m) => m.status === "joined"));
    return {
      key: event.id,
      title: event.name,
      startDate: event.date_time,
      place: formatPlace(event.destination, event.city),
      description: event.description ?? "",
      href: `/events/${event.id}`,
      rides: event.ride_groups.length,
      openSeats: event.ride_groups.reduce((sum, ride, i) => sum + Math.max(0, (ride.capacity ?? 0) - joined[i].length), 0),
      going: joined.some((members) => members.some((m) => m.user_id === userId)),
    };
  });
}

export const useRideEvents = (userId: string) =>
  useQuery({ queryKey: ["ride-events", userId], queryFn: () => fetchRideEvents(userId) });

/** One list, in date order. If both sources have an event, the one with rides wins. */
export function mergeEvents(rideEvents: UpcomingEvent[], haasEvents: HaasEvent[], now = Date.now()): UpcomingEvent[] {
  const fromCalendar = haasEvents
    .filter((e) => Date.parse(e.startDate) >= now && !rideEvents.some((r) => sameEvent(r, e)))
    .map((e) => ({
      key: e.uid,
      title: e.title,
      startDate: e.startDate,
      place: e.location,
      description: e.description,
      href: `/haas-events/${encodeURIComponent(e.uid)}`,
      rides: 0,
      openSeats: 0,
      going: false,
    }));
  return [...rideEvents, ...fromCalendar].sort((a, b) => Date.parse(a.startDate) - Date.parse(b.startDate));
}

const COUNTRY = /^(?:USA|U\.S\.A?\.?|United States(?: of America)?)$/i;
const STATE_OR_ZIP = /^(?:[A-Z]{2}|California)?\s*(?:\d{5}(?:-\d{4})?)?$/;

/** The city in a postal address, or "" when there is none to find.
 *  "2220 Piedmont Ave, Berkeley, CA 94720, United States" gives "Berkeley". */
export function parseCity(address?: string | null): string {
  const parts = (address ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  while (parts.length > 1 && (COUNTRY.test(parts.at(-1)!) || STATE_OR_ZIP.test(parts.at(-1)!))) parts.pop();
  return parts.length > 1 ? parts.at(-1)! : "";
}

/** "Ferry Building, San Francisco", without repeating a city the address already has. */
export function formatPlace(destination?: string | null, city?: string | null): string | null {
  const place = destination?.trim();
  // Events saved before the importer learned to spot this Campus Groups message
  if (!place || place === "TBD" || /sign in to download/i.test(place)) return null;
  const town = city?.trim();
  return !town || place.toLowerCase().includes(town.toLowerCase()) ? place : `${place}, ${town}`;
}
