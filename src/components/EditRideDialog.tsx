import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { emailRiders, isCarpool, type Ride } from "@/lib/rides";
import { cn, errorMessage } from "@/lib/utils";
import { format } from "date-fns";
import { CalendarIcon, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface EditRideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ride: Ride;
  currentMemberCount: number;
  onRideUpdated: () => void;
}

export const EditRideDialog = ({
  open,
  onOpenChange,
  ride,
  currentMemberCount,
  onRideUpdated,
}: EditRideDialogProps) => {
  const [departureDate, setDepartureDate] = useState<Date>(new Date(ride.departure_time));
  const [departureTime, setDepartureTime] = useState(format(new Date(ride.departure_time), "HH:mm"));
  const [meetingPoint, setMeetingPoint] = useState(ride.meeting_point || "");
  const [capacity, setCapacity] = useState(ride.capacity);
  const [minCapacity, setMinCapacity] = useState(ride.min_capacity);
  const [loading, setLoading] = useState(false);

  // Reset form when ride changes
  useEffect(() => {
    setDepartureDate(new Date(ride.departure_time));
    setDepartureTime(format(new Date(ride.departure_time), "HH:mm"));
    setMeetingPoint(ride.meeting_point || "");
    setCapacity(ride.capacity);
    setMinCapacity(ride.min_capacity);
  }, [ride]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Validations
    if (capacity < currentMemberCount) {
      toast.error(`Capacity cannot be less than current member count (${currentMemberCount})`);
      return;
    }

    if (capacity < 1) {
      toast.error("Capacity must be at least 1");
      return;
    }

    if (minCapacity < 1) {
      toast.error("Minimum capacity must be at least 1");
      return;
    }

    if (minCapacity > capacity) {
      toast.error("Minimum capacity cannot exceed maximum capacity");
      return;
    }

    const [hours, minutes] = departureTime.split(':');
    const dateTime = new Date(departureDate);
    dateTime.setHours(parseInt(hours, 10), parseInt(minutes, 10));

    if (dateTime < new Date()) {
      toast.error("Departure time must be in the future");
      return;
    }

    setLoading(true);

    try {
      const { data: updated, error } = await supabase
        .from('ride_groups')
        .update({
          departure_time: dateTime.toISOString(),
          meeting_point: meetingPoint.trim() || null,
          capacity,
          min_capacity: minCapacity,
        })
        .eq('id', ride.id)
        .select('id');
      if (error) throw error;
      if (updated.length === 0) throw new Error("Only the person who offered this ride can edit it");

      emailRiders(ride.id, { type: 'ride_updated' });

      toast.success("Ride updated");
      onOpenChange(false);
      onRideUpdated();
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the ride"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit ride</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Departure date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !departureDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {departureDate ? format(departureDate, "PPP") : <span>Pick a date</span>}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={departureDate}
                    onSelect={(date) => date && setDepartureDate(date)}
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label htmlFor="time">Departure time</Label>
              <Input
                id="time"
                type="time"
                value={departureTime}
                onChange={(e) => setDepartureTime(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="meetingPoint">Meeting point</Label>
            <Input
              id="meetingPoint"
              value={meetingPoint}
              onChange={(e) => setMeetingPoint(e.target.value)}
              placeholder="e.g. Haas Courtyard"
            />
            <p className="text-xs text-muted-foreground">
              The next vote from the group replaces this
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="capacity">{isCarpool(ride) ? "Seats, driver included" : "Seats, including you"}</Label>
              <Input
                id="capacity"
                type="number"
                min={currentMemberCount}
                value={capacity}
                onChange={(e) => setCapacity(parseInt(e.target.value, 10))}
                required
              />
              <p className="text-xs text-muted-foreground">
                {currentMemberCount} taken
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="minCapacity">Fewest people to go</Label>
              <Input
                id="minCapacity"
                type="number"
                min={1}
                max={capacity}
                value={minCapacity}
                onChange={(e) => setMinCapacity(parseInt(e.target.value, 10))}
                required
              />
            </div>
          </div>

          <div className="flex gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
