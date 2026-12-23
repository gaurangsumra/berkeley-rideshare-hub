import { Link } from "react-router-dom";
import { format } from "date-fns";
import { Calendar, Car, MapPin, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatPlace } from "@/lib/events";
import { isCarpool, type MyRide } from "@/lib/rides";

export const RideCard = ({ ride }: { ride: MyRide }) => (
  <Card className="relative transition-colors focus-within:border-accent hover:border-accent">
    <CardContent className="p-6">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="text-xl font-semibold text-primary">
          <Link to={`/rides/${ride.id}`} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:underline">
            {ride.events.name}
          </Link>
        </h3>
        <Badge variant={isCarpool(ride) ? "secondary" : "default"} className="shrink-0">
          {isCarpool(ride) ? "Carpool" : "Uber or Lyft"}
        </Badge>
      </div>

      <div className="space-y-2 text-sm text-muted-foreground">
        <p className="flex items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0" aria-hidden="true" />
          {format(new Date(ride.departure_time), "EEEE, MMM d 'at' h:mm a")}
        </p>
        <p className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          {formatPlace(ride.events.destination, ride.events.city) ?? "Location on Campus Groups"}
        </p>
        {ride.driver && (
          <p className="flex items-center gap-2">
            <User className="h-4 w-4 shrink-0" aria-hidden="true" />
            {ride.driver} is driving
          </p>
        )}
        {ride.meeting_point && (
          <p className="flex items-center gap-2 font-medium text-primary">
            <Car className="h-4 w-4 shrink-0" aria-hidden="true" />
            Meet at {ride.meeting_point}
          </p>
        )}
      </div>
    </CardContent>
  </Card>
);
