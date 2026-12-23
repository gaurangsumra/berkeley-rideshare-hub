import { Link } from "react-router-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { RatingBadge } from "@/components/RatingBadge";
import { initials, type Rider } from "@/lib/rides";

/** One person in a ride, linked to their profile. */
export const RiderRow = ({ rider, isMe }: { rider: Rider; isMe: boolean }) => (
  <Link
    to={`/users/${rider.id}`}
    className="flex items-center gap-3 rounded-lg p-2 transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <Avatar className="h-9 w-9">
      <AvatarImage src={rider.photo || undefined} alt="" />
      <AvatarFallback>{initials(rider.name)}</AvatarFallback>
    </Avatar>
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2">
        <span className="truncate text-sm font-medium">
          {rider.name}
          {isMe && " (you)"}
        </span>
        <RatingBadge userId={rider.id} />
      </span>
      {rider.program && <span className="block truncate text-xs text-muted-foreground">{rider.program}</span>}
    </span>
    {rider.role === "driver" && <Badge variant="secondary">Driver</Badge>}
    {rider.status === "invited" && <Badge variant="outline">Invited</Badge>}
  </Link>
);
