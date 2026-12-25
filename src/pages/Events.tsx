import { lazy, Suspense, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { CalendarPlus, Plus } from "lucide-react";
import { useMember } from "@/components/MembersOnly";
import { Navigation } from "@/components/Navigation";
import { EventCard } from "@/components/EventCard";
import { CreateEventDialog } from "@/components/CreateEventDialog";
import { ImportCalendarDialog } from "@/components/ImportCalendarDialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { mergeEvents, useHaasEvents, useRideEvents } from "@/lib/events";
import { isDemoMode } from "@/demo/mode";
import type { UpcomingEvent } from "@/types/event";

const DemoWelcome = lazy(() => import("@/demo/DemoWelcome").then((m) => ({ default: m.DemoWelcome })));

const byDate = (events: UpcomingEvent[]) => {
  const groups = new Map<string, UpcomingEvent[]>();
  for (const event of events) {
    const day = format(new Date(event.startDate), "EEEE, MMMM d, yyyy");
    groups.set(day, [...(groups.get(day) ?? []), event]);
  }
  return [...groups];
};

const Events = () => {
  const { userId } = useMember();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<"all" | "rides">("all");
  const [createOpen, setCreateOpen] = useState(false);
  // Google sends people back here after they connect a calendar.
  const backFromGoogle = params.get("action") === "google-import";
  const [importOpen, setImportOpen] = useState(backFromGoogle);

  const haas = useHaasEvents();
  const rides = useRideEvents(userId);
  const events = useMemo(() => mergeEvents(rides.data ?? [], haas.data ?? []), [rides.data, haas.data]);
  const withRides = events.filter((e) => e.rides > 0);
  const shown = filter === "rides" ? withRides : events;
  const loading = haas.isLoading || rides.isLoading;

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="container mx-auto max-w-4xl px-4 py-6">
        <div className="mb-6 space-y-4">
          <div>
            <h1 className="text-3xl font-bold text-primary">Events</h1>
            <p className="mt-1 text-muted-foreground">Pick an event, then join a ride or offer one</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Add event
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <CalendarPlus className="mr-2 h-4 w-4" aria-hidden="true" />
              Import calendar
            </Button>
          </div>
        </div>

        {isDemoMode() && (
          <Suspense fallback={null}>
            <DemoWelcome />
          </Suspense>
        )}

        {rides.isError && (
          <p role="alert" className="mb-6 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
            Rides could not be loaded, so this list only shows the Haas calendar. Refresh to try again.
          </p>
        )}

        {loading ? (
          <div className="space-y-4" aria-label="Loading events">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : events.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            <p>Nothing is coming up yet.</p>
            <p className="mt-1 text-sm">Add an event or import your calendar to start a ride.</p>
          </div>
        ) : (
          <>
            <ToggleGroup
              type="single"
              value={filter}
              onValueChange={(value) => value && setFilter(value as "all" | "rides")}
              className="mb-4 justify-start"
              aria-label="Filter events"
            >
              <ToggleGroupItem value="all">All ({events.length})</ToggleGroupItem>
              <ToggleGroupItem value="rides">With rides ({withRides.length})</ToggleGroupItem>
            </ToggleGroup>

            {shown.length === 0 && (
              <p className="py-8 text-center text-muted-foreground">No rides yet. Open an event to offer the first one.</p>
            )}

            <div className="space-y-6">
              {byDate(shown).map(([day, dayEvents]) => (
                <section key={day} className="space-y-3">
                  <h2 className="border-b pb-2 text-lg font-semibold text-primary">{day}</h2>
                  {dayEvents.map((event) => (
                    <EventCard key={event.key} event={event} />
                  ))}
                </section>
              ))}
            </div>
          </>
        )}
      </div>

      <CreateEventDialog open={createOpen} onOpenChange={setCreateOpen} onEventCreated={() => rides.refetch()} />
      <ImportCalendarDialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open);
          if (!open && backFromGoogle) setParams({}, { replace: true });
        }}
        onEventsImported={() => rides.refetch()}
        defaultTab={backFromGoogle ? "google" : "file"}
      />
      <Navigation />
    </div>
  );
};

export default Events;
