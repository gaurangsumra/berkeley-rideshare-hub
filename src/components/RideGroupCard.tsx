import { useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { Clock, MapPin, MessageCircle, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RiderRow } from "@/components/RiderRow";
import { hasLeft, isCarpool, joinRide, seatsLabel, type Ride } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";

interface RideGroupCardProps {
  ride: Ride;
  userId: string;
  onChange: () => void;
}

/** A ride on the event page. Everything a member can do lives on the ride page. */
export const RideGroupCard = ({ ride, userId, onChange }: RideGroupCardProps) => {
  const [joining, setJoining] = useState(false);
  const me = ride.riders.find((r) => r.id === userId);
  const full = ride.riders.length >= ride.capacity;
  const left = hasLeft(ride);

  const handleJoin = async () => {
    setJoining(true);
    try {
      await joinRide(ride, userId);
      toast.success("You're in. Say hello in the group chat.");
    } catch (error) {
      toast.error(errorMessage(error, "Could not join this ride"), { duration: 5000 });
    } finally {
      setJoining(false);
      onChange();
    }
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-xl">
            <Clock className="h-5 w-5" aria-hidden="true" />
            Leaves {format(new Date(ride.departure_time), "h:mm a")}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isCarpool(ride) ? "secondary" : "default"}>{isCarpool(ride) ? "Carpool" : "Uber or Lyft"}</Badge>
            <Badge variant="outline">
              <Users className="mr-1 h-3 w-3" aria-hidden="true" />
              {left ? "Left already" : seatsLabel(ride)}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {ride.meeting_point && (
          <p className="flex items-center gap-2 rounded-lg bg-primary/5 p-3 text-sm font-medium text-primary">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            Meet at {ride.meeting_point}
          </p>
        )}

        <div className="-mx-2">
          {ride.riders.map((rider) => (
            <RiderRow key={rider.id} rider={rider} isMe={rider.id === userId} />
          ))}
          {ride.riders.length === 0 && <p className="px-2 text-sm text-muted-foreground">Nobody is in this ride yet.</p>}
        </div>

        {me ? (
          <div className="flex gap-2">
            <Button asChild className="flex-1">
              <Link to={`/rides/${ride.id}`}>{me.status === "invited" ? "Answer the invite" : "Open your ride"}</Link>
            </Button>
            {me.status !== "invited" && (
              <Button asChild variant="outline">
                <Link to={`/rides/${ride.id}?openChat=true`}>
                  <MessageCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  Chat
                </Link>
              </Button>
            )}
          </div>
        ) : (
          !left &&
          !full && (
            <Button onClick={handleJoin} disabled={joining} className="w-full">
              {joining ? "Joining..." : "Join ride"}
            </Button>
          )
        )}
      </CardContent>
    </Card>
  );
};
