import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Car, Clock, MapPin } from "lucide-react";
import { format } from "date-fns";
import type { UpcomingEvent } from "@/types/event";

const rideSummary = ({ rides, openSeats }: UpcomingEvent) => {
  if (rides === 0) return "No rides yet";
  const count = `${rides} ${rides === 1 ? "ride" : "rides"}`;
  return openSeats === 0 ? `${count}, all full` : `${count}, ${openSeats} open ${openSeats === 1 ? "seat" : "seats"}`;
};

export const EventCard = ({ event }: { event: UpcomingEvent }) => (
  <Card className="relative transition-colors focus-within:border-accent hover:border-accent">
    <CardContent className="p-6">
      <div className="mb-3 flex items-start justify-between gap-3">
        <h3 className="text-xl font-semibold text-primary">
          {/* The link covers the whole card, so it stays one tab stop. */}
          <Link to={event.href} className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:underline">
            {event.title}
          </Link>
        </h3>
        {event.going && <Badge className="shrink-0">You're going</Badge>}
      </div>

      <div className="space-y-2 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{format(new Date(event.startDate), "h:mm a")}</span>
        </div>
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{event.place ?? "Location on Campus Groups"}</span>
        </div>
        <div className={`flex items-center gap-2 ${event.openSeats > 0 ? "font-medium text-primary" : ""}`}>
          <Car className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{rideSummary(event)}</span>
        </div>
      </div>

      {event.description && <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{event.description}</p>}
    </CardContent>
  </Card>
);
