import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { format } from "date-fns";
import { toast } from "sonner";
import { CARPOOL, isCarpool, RIDESHARE, tellRiders } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";

interface CreateRideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventDate: string;
  /** Resolves when the form is submitted, so an event from the Haas calendar is
   *  only saved once somebody offers a ride to it. */
  getEventId: () => Promise<string>;
  onRideCreated: (eventId: string) => void;
  invitees?: string[];
}

const HOUR = 60 * 60 * 1000;

/** Leaving an hour before the event is the usual case. Local date, not UTC: an
 *  evening event in Berkeley is already "tomorrow" in UTC. */
const defaults = (eventDate: string) => {
  const departure = new Date(new Date(eventDate).getTime() - HOUR);
  return {
    date: format(departure, "yyyy-MM-dd"),
    time: format(departure, "HH:mm"),
    rideshare: true,
    carpool: false,
    rideshareCapacity: 4,
    maxCapacity: 3,
    minCapacity: 1,
  };
};

export const CreateRideDialog = ({ open, onOpenChange, eventDate, getEventId, onRideCreated, invitees = [] }: CreateRideDialogProps) => {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState(() => defaults(eventDate));

  useEffect(() => {
    if (open) setFormData(defaults(eventDate));
  }, [open, eventDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.rideshare && !formData.carpool) {
      toast.error("Choose Uber or Lyft, or your own car");
      return;
    }
    const departure = new Date(`${formData.date}T${formData.time}`);
    if (departure < new Date()) {
      toast.error("The departure time has already passed");
      return;
    }
    const seats = Math.min(formData.rideshare ? formData.rideshareCapacity : Infinity, formData.carpool ? formData.maxCapacity + 1 : Infinity);
    if (invitees.length + 1 > seats) {
      toast.error(`You're inviting ${invitees.length} people, so the ride needs at least ${invitees.length + 1} seats`);
      return;
    }

    try {
      setLoading(true);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Please sign in again");
      const userId = session.user.id;
      const eventId = await getEventId();

      const shared = { event_id: eventId, departure_time: departure.toISOString(), created_by: userId };
      const { data: rides, error: rideError } = await supabase
        .from("ride_groups")
        .insert([
          ...(formData.rideshare ? [{ ...shared, travel_mode: RIDESHARE, capacity: formData.rideshareCapacity, min_capacity: 1 }] : []),
          ...(formData.carpool ? [{ ...shared, travel_mode: CARPOOL, capacity: formData.maxCapacity + 1, min_capacity: formData.minCapacity }] : []),
        ])
        .select("id, travel_mode");
      if (rideError) throw rideError;

      const { error: memberError } = await supabase.from("ride_members").insert(
        rides.flatMap((ride) => [
          { ride_id: ride.id, user_id: userId, status: "joined", role: isCarpool(ride) ? "driver" : null },
          ...invitees.map((id) => ({ ride_id: ride.id, user_id: id, status: "invited", role: null })),
        ])
      );
      if (memberError) {
        // A ride with nobody in it helps no one.
        await supabase.from("ride_groups").delete().in("id", rides.map((ride) => ride.id));
        throw memberError;
      }

      if (invitees.length > 0) {
        for (const ride of rides) {
          await tellRiders(ride.id, userId, {
            type: "ride_invite",
            title: "Ride invitation",
            message: `You're invited to a ride leaving ${format(departure, "EEEE 'at' h:mm a")}`,
          });
        }
      }

      toast.success(rides.length > 1 ? "Your rides are up" : "Your ride is up");
      onOpenChange(false);
      onRideCreated(eventId);
    } catch (error) {
      toast.error(errorMessage(error, "Could not create the ride"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[450px]">
        <DialogHeader>
          <DialogTitle>Offer a ride</DialogTitle>
          <DialogDescription>
            {invitees.length > 0
              ? `${invitees.length} ${invitees.length === 1 ? "person" : "people"} will get an invitation`
              : "Other students going to this event can join it"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label htmlFor="date">Departure date</Label>
              <Input
                id="date"
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                required
              />
            </div>
            <div>
              <Label htmlFor="time">Departure time</Label>
              <Input
                id="time"
                type="time"
                value={formData.time}
                onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                required
              />
            </div>
          </div>

          <div>
            <p className="text-sm font-medium">How are you getting there?</p>
            <div className="mt-2 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="rideshare"
                    checked={formData.rideshare}
                    onCheckedChange={(checked) => setFormData({ ...formData, rideshare: checked as boolean })}
                  />
                  <Label htmlFor="rideshare" className="font-normal cursor-pointer">
                    Uber or Lyft
                  </Label>
                </div>
                <p className="text-xs text-muted-foreground ml-6">
                  No car needed. Everyone splits the fare.
                </p>
              </div>
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="carpool"
                    checked={formData.carpool}
                    onCheckedChange={(checked) => setFormData({ ...formData, carpool: checked as boolean })}
                  />
                  <Label htmlFor="carpool" className="font-normal cursor-pointer">
                    My own car
                  </Label>
                </div>
                <p className="text-xs text-muted-foreground ml-6">
                  You drive and take passengers.
                </p>
              </div>
            </div>
          </div>

          {formData.rideshare && (
            <div className="space-y-2 p-4 bg-muted/50 rounded-lg">
              <Label htmlFor="rideshareCapacity">Seats, including you</Label>
              <Input
                id="rideshareCapacity"
                type="number"
                min="2"
                max="7"
                value={formData.rideshareCapacity}
                onChange={(e) => setFormData({
                  ...formData,
                  rideshareCapacity: Math.max(1, parseInt(e.target.value, 10) || 1)
                })}
                className="mt-1"
              />
            </div>
          )}

          {formData.carpool && (
            <div className="space-y-4 p-4 bg-muted/50 rounded-lg">
              <div>
                <Label htmlFor="maxCapacity">Passenger seats</Label>
                <Input
                  id="maxCapacity"
                  type="number"
                  min="1"
                  value={formData.maxCapacity}
                  onChange={(e) => setFormData({
                    ...formData,
                    maxCapacity: Math.max(1, parseInt(e.target.value, 10) || 1),
                    minCapacity: Math.min(formData.minCapacity, parseInt(e.target.value, 10) || 1)
                  })}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="minCapacity">Fewest passengers you'd drive for</Label>
                <Input
                  id="minCapacity"
                  type="number"
                  min="1"
                  max={formData.maxCapacity}
                  value={formData.minCapacity}
                  onChange={(e) => setFormData({
                    ...formData,
                    minCapacity: Math.max(1, Math.min(formData.maxCapacity, parseInt(e.target.value, 10) || 1))
                  })}
                  className="mt-1"
                />
              </div>
            </div>
          )}

          <div className="flex gap-2 justify-end pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : "Offer ride"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};