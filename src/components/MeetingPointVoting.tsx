import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMember } from "@/components/MembersOnly";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { emailRiders } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";

const USUAL_SPOTS = ["Haas Courtyard", "Downtown Berkeley BART", "Clark Kerr Campus"];

interface MeetingPointVotingProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rideId: string;
}

const fetchVotes = async (rideId: string) => {
  const { data, error } = await supabase.from("meeting_votes").select("vote_option, user_id").eq("ride_id", rideId);
  if (error) throw error;
  return data;
};

const leaders = (votes: { vote_option: string }[]) => {
  const tally = new Map<string, number>();
  for (const { vote_option } of votes) tally.set(vote_option, (tally.get(vote_option) ?? 0) + 1);
  const top = Math.max(0, ...tally.values());
  return [...tally].filter(([, count]) => count === top).map(([spot]) => spot).sort().join(" OR ");
};

/** Vote for one or more spots. The database keeps the ride's meeting point equal
 *  to the leading spot (trg_sync_meeting_point), so there is nothing to confirm. */
export const MeetingPointVoting = ({ open, onOpenChange, rideId }: MeetingPointVotingProps) => {
  const { userId } = useMember();
  const [added, setAdded] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: votes = [], refetch, isError } = useQuery({ queryKey: ["votes", rideId], queryFn: () => fetchVotes(rideId), enabled: open });

  useEffect(() => {
    if (open) refetch();
  }, [open, refetch]);

  const spots = [...new Set([...USUAL_SPOTS, ...votes.map((v) => v.vote_option), ...added])];
  const count = (spot: string) => votes.filter((v) => v.vote_option === spot).length;
  const isMine = (spot: string) => votes.some((v) => v.vote_option === spot && v.user_id === userId);
  const leading = leaders(votes);

  const toggle = async (spot: string) => {
    setSaving(true);
    try {
      const { error } = isMine(spot)
        ? await supabase.from("meeting_votes").delete().eq("ride_id", rideId).eq("user_id", userId).eq("vote_option", spot)
        : await supabase.from("meeting_votes").insert({ ride_id: rideId, user_id: userId, vote_option: spot });
      if (error) throw error;

      const { data: now } = await refetch();
      const winner = leaders(now ?? []);
      if (winner && winner !== leading) {
        toast.success(`Meeting point: ${winner}`);
        emailRiders(rideId, { type: "meeting_point_changed" });
      }
    } catch (error) {
      toast.error(errorMessage(error, "Your vote was not saved"));
    } finally {
      setSaving(false);
    }
  };

  const addSpot = (event: React.FormEvent) => {
    event.preventDefault();
    const spot = typed.trim();
    if (!spot) return;
    setTyped("");
    if (!spots.includes(spot)) setAdded([...added, spot]);
    if (!isMine(spot)) toggle(spot);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="h-5 w-5" aria-hidden="true" />
            Where do you want to meet?
          </DialogTitle>
          <DialogDescription>{leading ? `Leading: ${leading}` : "Tick every spot that works for you. The one with the most votes wins."}</DialogDescription>
        </DialogHeader>

        {isError ? (
          <p className="text-sm text-muted-foreground">The votes didn't load. Close this and try again.</p>
        ) : (
          <div className="space-y-2">
            {spots.map((spot) => (
              <label
                key={spot}
                className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-colors hover:bg-primary/5 has-[[data-state=checked]]:border-primary"
              >
                <Checkbox checked={isMine(spot)} onCheckedChange={() => toggle(spot)} disabled={saving} />
                <span className="flex-1">{spot}</span>
                <Badge variant="outline">
                  {count(spot)} {count(spot) === 1 ? "vote" : "votes"}
                </Badge>
              </label>
            ))}
          </div>
        )}

        <form onSubmit={addSpot} className="flex gap-2">
          <Input placeholder="Somewhere else" aria-label="Suggest another spot" value={typed} maxLength={80} onChange={(e) => setTyped(e.target.value)} />
          <Button type="submit" size="icon" variant="outline" aria-label="Add and vote for this spot" disabled={saving || !typed.trim()}>
            <Plus className="h-4 w-4" />
          </Button>
        </form>

        <Button onClick={() => onOpenChange(false)}>Done</Button>
      </DialogContent>
    </Dialog>
  );
};
