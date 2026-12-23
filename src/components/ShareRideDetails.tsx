import { format } from "date-fns";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Ride } from "@/lib/rides";

interface ShareRideDetailsProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ride: Ride;
  eventName: string;
  place: string | null;
}

/** Plain-text trip details for family or a friend. It has no link into the ride:
 *  joining goes through an invite, which only works once. */
export const ShareRideDetails = ({ open, onOpenChange, ride, eventName, place }: ShareRideDetailsProps) => {
  const driver = ride.riders.find((r) => r.role === "driver");
  const text = [
    `My ride to ${eventName}`,
    place && `Going to: ${place}`,
    `Leaving: ${format(new Date(ride.departure_time), "EEEE, MMMM d 'at' h:mm a")}`,
    ride.meeting_point && `From: ${ride.meeting_point}`,
    driver ? `Driver: ${driver.name}` : "Travelling by Uber or Lyft",
    `With: ${ride.riders.map((r) => r.name).join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Copying is blocked in this browser. Select the text and copy it by hand.");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: `Ride to ${eventName}`, text });
    } catch (error) {
      if ((error as Error).name !== "AbortError") copy();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Share your trip</DialogTitle>
          <DialogDescription>Let someone at home know where you are and who you're with.</DialogDescription>
        </DialogHeader>
        <pre className="select-all whitespace-pre-wrap rounded-lg bg-muted p-4 font-sans text-sm leading-relaxed">{text}</pre>
        <div className="flex gap-2">
          <Button onClick={copy} variant="outline" className="flex-1">
            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
            Copy
          </Button>
          {"share" in navigator && (
            <Button onClick={share} className="flex-1">
              <Share2 className="mr-2 h-4 w-4" aria-hidden="true" />
              Share
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
