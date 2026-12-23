import { useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { CreateRideDialog } from "@/components/CreateRideDialog";
import { EventHero } from "@/components/EventHero";
import { useMember } from "@/components/MembersOnly";
import { Navigation } from "@/components/Navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { parseCity, useHaasEvents } from "@/lib/events";
import type { HaasEvent } from "@/types/event";

const findSaved = async (event: HaasEvent) => {
  const { data, error } = await supabase
    .from("events")
    .select("id")
    .eq("name", event.title)
    .eq("date_time", event.startDate)
    .order("created_at")
    .limit(1);
  if (error) throw error;
  return data[0]?.id ?? null;
};

/** A Haas calendar event nobody has offered a ride to. Once somebody does, the
 *  event is saved in the app and lives at /events/:id. */
const HaasEventDetail = () => {
  const { eventUid = "" } = useParams();
  const navigate = useNavigate();
  const { userId } = useMember();
  const [createOpen, setCreateOpen] = useState(false);

  const calendar = useHaasEvents();
  const event = calendar.data?.find((e) => e.uid === eventUid);
  const saved = useQuery({ queryKey: ["saved-event", eventUid], queryFn: () => findSaved(event!), enabled: !!event });

  const saveEvent = async () => {
    const existing = await findSaved(event!);
    if (existing) return existing;
    const { data, error } = await supabase
      .from("events")
      .insert({
        name: event!.title,
        destination: event!.location ?? "TBD",
        city: parseCity(event!.location) || "Berkeley",
        date_time: event!.startDate,
        description: event!.description || null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  };

  if (calendar.isLoading || (event && saved.isLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (saved.data) return <Navigate to={`/events/${saved.data}`} replace />;

  if (!event) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4 text-center">
        <div>
          <p className="text-muted-foreground">This event is no longer on the Haas calendar.</p>
          <Button onClick={() => navigate("/events")} className="mt-4">
            See all events
          </Button>
        </div>
        <Navigation />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="container mx-auto max-w-4xl px-4 py-6">
        <Button variant="ghost" onClick={() => navigate("/events")} className="mb-4 -ml-3">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          All events
        </Button>

        <EventHero title={event.title} startDate={event.startDate} place={event.location} description={event.description} link={event.url} />

        <h2 className="mb-4 text-2xl font-bold text-primary">Rides</h2>
        <Card>
          <CardContent className="py-12 text-center">
            <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
            <p className="mb-4 text-muted-foreground">Nobody has offered a ride yet.</p>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Offer the first ride
            </Button>
          </CardContent>
        </Card>
      </div>

      <CreateRideDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        eventDate={event.startDate}
        getEventId={saveEvent}
        onRideCreated={(eventId) => navigate(`/events/${eventId}`, { replace: true })}
      />
      <Navigation />
    </div>
  );
};

export default HaasEventDetail;
