import { format } from "date-fns";
import { Calendar, Clock, ExternalLink, MapPin, MoreVertical } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import campanile from "@/assets/campanile-bay.jpg";

interface EventHeroProps {
  title: string;
  startDate: string;
  place: string | null;
  description?: string | null;
  /** The event's own page, for events from the Haas calendar */
  link?: string;
  onEdit?: () => void;
  onDelete?: () => void;
}

export const EventHero = ({ title, startDate, place, description, link, onEdit, onDelete }: EventHeroProps) => {
  const start = new Date(startDate);

  return (
    <div className="relative mb-8 overflow-hidden rounded-lg border border-primary/20 bg-gradient-to-br from-primary/20 via-primary/10 to-background">
      <div className="absolute inset-0 bg-cover bg-center opacity-10" style={{ backgroundImage: `url(${campanile})` }} />

      <div className="relative p-6 md:p-10">
        <div className="mb-6 flex items-start justify-between gap-4">
          <h1 className="text-3xl font-bold text-foreground md:text-5xl">{title}</h1>
          {(onEdit || onDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="shrink-0 bg-background/80" aria-label="Event options">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onEdit}>Edit event</DropdownMenuItem>
                <DropdownMenuItem onClick={onDelete} className="text-destructive">
                  Delete event
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        <div className="flex flex-col gap-3 text-foreground/80 md:flex-row md:flex-wrap md:gap-x-8 md:text-lg">
          <p className="flex items-center gap-2">
            <Calendar className="h-5 w-5 shrink-0" aria-hidden="true" />
            {format(start, "EEEE, MMMM d, yyyy")}
          </p>
          <p className="flex items-center gap-2">
            <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
            {format(start, "h:mm a")}
          </p>
          <p className="flex items-center gap-2">
            <MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />
            {place ? (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                {place}
              </a>
            ) : (
              "Location on Campus Groups"
            )}
          </p>
        </div>

        {description && <p className="mt-6 line-clamp-6 max-w-3xl whitespace-pre-line leading-relaxed text-foreground/80">{description}</p>}

        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
          >
            View on Campus Groups
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
};
