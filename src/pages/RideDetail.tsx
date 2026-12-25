import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, CheckCircle, Clock, DollarSign, MapPin, MessageCircle, Pencil, Share2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { AttendanceSurveyDialog } from "@/components/AttendanceSurveyDialog";
import { EditRideDialog } from "@/components/EditRideDialog";
import { FareCard } from "@/components/FareCard";
import { InviteDialog } from "@/components/InviteDialog";
import { MeetingPointVoting } from "@/components/MeetingPointVoting";
import { useMember } from "@/components/MembersOnly";
import { Navigation } from "@/components/Navigation";
import { PostRidePaymentDialog } from "@/components/PostRidePaymentDialog";
import { RideGroupChat } from "@/components/RideGroupChat";
import { RiderRow } from "@/components/RiderRow";
import { ShareRideDetails } from "@/components/ShareRideDetails";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRideUpdates } from "@/hooks/useRideUpdates";
import { useUserRole } from "@/hooks/useUserRole";
import { formatPlace } from "@/lib/events";
import { cancelRide, fetchRide, hasLeft, isCarpool, joinRide, leaveRide, seatsLabel } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";

type Panel = "chat" | "vote" | "share" | "invite" | "fare" | "attendance" | "edit" | "leave" | "cancel" | null;

const RideDetail = () => {
  const { rideId = "" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { userId } = useMember();
  const { isAdmin } = useUserRole();
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["ride", rideId], queryFn: () => fetchRide(rideId) });
  useRideUpdates({ rideId }, refetch);

  const me = data?.ride.riders.find((r) => r.id === userId);
  const isMember = me?.status === "joined";

  // Links in notifications and emails open the chat directly.
  const wantsChat = params.get("openChat") === "true";
  useEffect(() => {
    if (!wantsChat || !isMember) return;
    setPanel("chat");
    setParams({}, { replace: true });
  }, [wantsChat, isMember, setParams]);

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
          <p className="text-muted-foreground">{isError ? "This ride didn't load." : "This ride was cancelled, or you don't have access to it."}</p>
          <Button onClick={() => (isError ? refetch() : navigate("/my-rides"))} className="mt-4">
            {isError ? "Try again" : "Go to my rides"}
          </Button>
        </div>
        <Navigation />
      </div>
    );
  }

  const { ride, event, fares } = data;
  const left = hasLeft(ride);
  const full = ride.riders.length >= ride.capacity;
  const isDriver = me?.role === "driver";
  const canManage = ride.created_by === userId || isAdmin;
  const place = formatPlace(event.destination, event.city);
  const joined = ride.riders.filter((r) => r.status === "joined");
  const closeOn = (name: Panel) => (open: boolean) => setPanel(open ? name : null);

  const act = async (action: () => Promise<void>, done: string, failed: string) => {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      return true;
    } catch (error) {
      toast.error(errorMessage(error, failed), { duration: 5000 });
      return false;
    } finally {
      setBusy(false);
      setPanel(null);
      refetch();
    }
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      <Navigation />

      <div className="container mx-auto max-w-4xl space-y-6 px-4 py-6">
        <Button variant="ghost" onClick={() => navigate(`/events/${event.id}`)} className="-mb-2 -ml-3">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Back to event
        </Button>

        <Card className="bg-gradient-to-br from-primary/10 to-accent/10">
          <CardContent className="flex flex-wrap items-start justify-between gap-3 pt-6">
            <div>
              <h1 className="mb-1 text-2xl font-bold text-primary">{event.name}</h1>
              {place && <p className="text-muted-foreground">{place}</p>}
            </div>
            <Badge variant="secondary">{format(new Date(event.date_time), "EEE, MMM d, h:mm a")}</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-3 text-lg font-semibold">
                <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
                {left ? "Left" : "Leaves"} {format(new Date(ride.departure_time), "EEEE 'at' h:mm a")}
              </p>
              <div className="flex gap-2">
                <Badge variant={isCarpool(ride) ? "secondary" : "default"}>{isCarpool(ride) ? "Carpool" : "Uber or Lyft"}</Badge>
                {!left && (
                  <Badge variant="outline">
                    <Users className="mr-1 h-3 w-3" aria-hidden="true" />
                    {seatsLabel(ride)}
                  </Badge>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-primary/5 p-3">
              <p className="flex items-center gap-3">
                <MapPin className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                {ride.meeting_point ? (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${ride.meeting_point}, Berkeley, CA`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    {ride.meeting_point}
                  </a>
                ) : (
                  <span className="text-muted-foreground">No meeting point yet</span>
                )}
              </p>
              {isMember && !left && (
                <Button variant="outline" size="sm" onClick={() => setPanel("vote")}>
                  Vote
                </Button>
              )}
            </div>

            <div className="-mx-2">
              {ride.riders.map((rider) => (
                <RiderRow key={rider.id} rider={rider} isMe={rider.id === userId} />
              ))}
            </div>
          </CardContent>
        </Card>

        {isMember && fares.map((fare) => <FareCard key={fare.id} fare={fare} riders={ride.riders} userId={userId} />)}

        {me?.status === "invited" && !left && (
          <Card className="border-accent">
            <CardContent className="space-y-3 pt-6">
              <p className="font-semibold">You're invited to this ride</p>
              <div className="flex gap-2">
                <Button disabled={busy} className="flex-1" onClick={() => act(() => joinRide(ride, userId), "You're in", "Could not join this ride")}>
                  Accept
                </Button>
                <Button
                  disabled={busy}
                  variant="outline"
                  onClick={async () => {
                    if (await act(() => leaveRide(ride.id, userId), "Invite declined", "Could not decline the invite")) navigate(`/events/${event.id}`);
                  }}
                >
                  Decline
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {!me && !left && !full && (
          <Button size="lg" className="w-full" disabled={busy} onClick={() => act(() => joinRide(ride, userId), "You're in. Say hello in the group chat.", "Could not join this ride")}>
            {busy ? "Joining..." : "Join ride"}
          </Button>
        )}

        {isMember && (
          <div className="space-y-3">
            <Button size="lg" className="w-full" onClick={() => setPanel("chat")}>
              <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
              Group chat
            </Button>

            <div className="grid grid-cols-2 gap-3">
              <Button variant="outline" onClick={() => setPanel("share")}>
                <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
                Share details
              </Button>
              {!left && !full && (
                <Button variant="outline" onClick={() => setPanel("invite")}>
                  <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Invite
                </Button>
              )}
              {ride.riders.length > 1 && fares.length === 0 && (
                <Button variant="outline" onClick={() => setPanel("fare")}>
                  <DollarSign className="mr-2 h-4 w-4" aria-hidden="true" />
                  {isCarpool(ride) ? "Split the gas" : "Split the fare"}
                </Button>
              )}
              {left && (
                <Button variant="outline" onClick={() => setPanel("attendance")}>
                  <CheckCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  Who came?
                </Button>
              )}
              {canManage && !left && (
                <Button variant="outline" onClick={() => setPanel("edit")}>
                  <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                  Edit
                </Button>
              )}
            </div>

            {!left && (
              <div className="flex justify-center gap-2 pt-2">
                {!isDriver && (
                  <Button variant="ghost" className="text-muted-foreground" onClick={() => setPanel("leave")}>
                    Leave this ride
                  </Button>
                )}
                {canManage && (
                  <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setPanel("cancel")}>
                    Cancel the ride
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {!isMember && (
          <p className="text-center text-sm text-muted-foreground">
            <Link to={`/events/${event.id}`} className="underline underline-offset-4">
              See every ride to {event.name}
            </Link>
          </p>
        )}
      </div>

      {isMember && (
        <>
          <RideGroupChat
            open={panel === "chat"}
            onOpenChange={closeOn("chat")}
            rideId={ride.id}
            rideName={`${event.name}, ${format(new Date(ride.departure_time), "EEE h:mm a")}`}
          />
          <MeetingPointVoting open={panel === "vote"} onOpenChange={closeOn("vote")} rideId={ride.id} />
          <ShareRideDetails open={panel === "share"} onOpenChange={closeOn("share")} ride={ride} eventName={event.name} place={place} />
          <InviteDialog open={panel === "invite"} onOpenChange={closeOn("invite")} rideId={ride.id} />
          <PostRidePaymentDialog
            open={panel === "fare"}
            onOpenChange={closeOn("fare")}
            rideId={ride.id}
            members={joined}
            currentUserId={userId}
            travelMode={ride.travel_mode}
            eventName={event.name}
            onRecorded={refetch}
          />
          <AttendanceSurveyDialog
            open={panel === "attendance"}
            onOpenChange={closeOn("attendance")}
            rideId={ride.id}
            eventName={event.name}
            onSubmitted={refetch}
          />
        </>
      )}

      {canManage && (
        <EditRideDialog open={panel === "edit"} onOpenChange={closeOn("edit")} ride={ride} currentMemberCount={ride.riders.length} onRideUpdated={refetch} />
      )}

      <AlertDialog open={panel === "leave"} onOpenChange={closeOn("leave")}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave this ride?</AlertDialogTitle>
            <AlertDialogDescription>The others will be told. You can rejoin while there is a seat.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Stay</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={() => act(() => leaveRide(ride.id, userId), "You left the ride", "Could not leave this ride")}>
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={panel === "cancel"} onOpenChange={closeOn("cancel")}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this ride?</AlertDialogTitle>
            <AlertDialogDescription>
              {ride.riders.length > 1
                ? `${ride.riders.length - 1} other ${ride.riders.length === 2 ? "person is" : "people are"} in it. They will be told, and the chat will be deleted.`
                : "It cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (await act(() => cancelRide(ride.id), "Ride cancelled", "Could not cancel this ride")) navigate(`/events/${event.id}`);
              }}
            >
              Cancel ride
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default RideDetail;
