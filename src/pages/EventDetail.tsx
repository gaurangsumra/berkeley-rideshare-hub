import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { CreateRideDialog } from "@/components/CreateRideDialog";
import { EditEventDialog } from "@/components/EditEventDialog";
import { EventHero } from "@/components/EventHero";
import { useMember } from "@/components/MembersOnly";
import { Navigation } from "@/components/Navigation";
import { RideGroupCard } from "@/components/RideGroupCard";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useRideUpdates } from "@/hooks/useRideUpdates";
import { useUserRole } from "@/hooks/useUserRole";
import { formatPlace } from "@/lib/events";
import { fetchEvent, initials } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";

const EventDetail = () => {
  const { eventId = "" } = useParams();
  const navigate = useNavigate();
  const { userId, isBerkeley } = useMember();
  const { isAdmin } = useUserRole();
  const [selected, setSelected] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["event", eventId], queryFn: () => fetchEvent(eventId) });
  useRideUpdates({ eventId }, refetch);

  const handleDelete = async () => {
    const { data: deleted, error } = await supabase.from("events").delete().eq("id", eventId).select("id");
    if (error || deleted.length === 0) {
      toast.error(errorMessage(error, "Could not delete this event"));
      return;
    }
    toast.success("Event deleted");
    navigate("/events");
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4 text-center">
        <div>
          <p className="text-muted-foreground">{isError ? "This event didn't load." : "This event doesn't exist any more."}</p>
          <Button onClick={() => (isError ? refetch() : navigate("/events"))} className="mt-4">
            {isError ? "Try again" : "See all events"}
          </Button>
        </div>
        <Navigation />
      </div>
    );
  }

  const { event, rides, waiting } = data;
  const canEdit = isAdmin || event.created_by === userId;
  const isOver = Date.parse(event.date_time) < Date.now();
  const canOffer = isBerkeley && !isOver;
  const others = waiting.filter((person) => person.id !== userId);

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="container mx-auto max-w-4xl px-4 py-6">
        <Button variant="ghost" onClick={() => navigate(isBerkeley ? "/events" : "/my-rides")} className="mb-4 -ml-3">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          {isBerkeley ? "All events" : "My rides"}
        </Button>

        <EventHero
          title={event.name}
          startDate={event.date_time}
          place={formatPlace(event.destination, event.city)}
          description={event.description}
          onEdit={canEdit ? () => setEditOpen(true) : undefined}
          onDelete={canEdit ? () => setDeleteOpen(true) : undefined}
        />

        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="text-2xl font-bold text-primary">Rides</h2>
          {canOffer && rides.length > 0 && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Offer a ride
            </Button>
          )}
        </div>

        {rides.length === 0 ? (
          <Card className="mb-8">
            <CardContent className="py-12 text-center">
              <Users className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden="true" />
              <p className="mb-4 text-muted-foreground">{isOver ? "Nobody shared a ride to this one." : "Nobody has offered a ride yet."}</p>
              {canOffer && (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Offer the first ride
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="mb-10 space-y-4">
            {rides.map((ride) => (
              <RideGroupCard key={ride.id} ride={ride} userId={userId} onChange={refetch} />
            ))}
          </div>
        )}

        {canOffer && others.length > 0 && (
          <section className="space-y-3">
            <div>
              <h2 className="text-xl font-bold text-primary">Going, but no ride yet</h2>
              <p className="text-sm text-muted-foreground">Tick people to invite them to a ride you offer.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {others.map((person) => (
                <label
                  key={person.id}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-primary/5 has-[[data-state=checked]]:border-primary"
                >
                  <Checkbox
                    checked={selected.includes(person.id)}
                    onCheckedChange={(on) => setSelected((ids) => (on ? [...ids, person.id] : ids.filter((id) => id !== person.id)))}
                  />
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={person.photo || undefined} alt="" />
                    <AvatarFallback>{initials(person.name)}</AvatarFallback>
                  </Avatar>
                  <span>
                    <span className="block text-sm font-medium">{person.name}</span>
                    <span className="block text-xs text-muted-foreground">{person.program || "Student"}</span>
                  </span>
                </label>
              ))}
            </div>
            {selected.length > 0 && (
              <Button onClick={() => setCreateOpen(true)}>
                Offer a ride to {selected.length} {selected.length === 1 ? "person" : "people"}
              </Button>
            )}
          </section>
        )}
      </div>

      <CreateRideDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        eventDate={event.date_time}
        getEventId={async () => event.id}
        invitees={selected}
        onRideCreated={() => {
          setSelected([]);
          refetch();
        }}
      />
      <EditEventDialog open={editOpen} onOpenChange={setEditOpen} event={event} onEventUpdated={refetch} />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {event.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {rides.length > 0
                ? `This also cancels ${rides.length === 1 ? "its ride and tells the people in it" : `its ${rides.length} rides and tells the people in them`}. It cannot be undone.`
                : "This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete event
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Navigation />
    </div>
  );
};

export default EventDetail;
