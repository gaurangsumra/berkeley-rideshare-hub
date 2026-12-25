import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";
import { Loader2, Users, Clock, Star } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { initials } from "@/lib/rides";
import { errorMessage } from "@/lib/utils";
import { PostRidePaymentDialog } from "./PostRidePaymentDialog";

const StarRating = ({ name, value, onChange }: { name: string; value: number; onChange: (value: number) => void }) => (
  <div role="radiogroup" aria-label={`Rate ${name}`} className="ml-7 mt-2 flex items-center">
    {[1, 2, 3, 4, 5].map((n) => (
      <button
        key={n}
        type="button"
        role="radio"
        aria-checked={value === n}
        aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
        onClick={() => onChange(value === n ? 0 : n)}
        className="rounded p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Star className={`h-5 w-5 ${n <= value ? "fill-accent text-accent" : "text-muted-foreground/50"}`} />
      </button>
    ))}
    {value === 0 && <span className="ml-1 text-xs text-muted-foreground">Rate them (optional)</span>}
  </div>
);

interface RideMember {
  user_id: string;
  profiles: {
    name: string;
    photo: string | null;
  };
}

interface Survey {
  id: string;
  ride_id: string;
  survey_deadline: string;
  survey_status: string | null;
  total_members: number;
  responses_received: number;
}

interface AttendanceSurveyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rideId: string;
  eventName: string;
  onSubmitted?: () => void;
}

export const AttendanceSurveyDialog = ({
  open,
  onOpenChange,
  rideId,
  eventName,
  onSubmitted,
}: AttendanceSurveyDialogProps) => {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [members, setMembers] = useState<RideMember[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [stars, setStars] = useState<Record<string, number>>({});
  const [respondents, setRespondents] = useState<string[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [showPaymentDialog, setShowPaymentDialog] = useState(false);
  const [rideDetails, setRideDetails] = useState<any>(null);

  useEffect(() => {
    if (open && rideId) {
      fetchSurveyData();
    }
  }, [open, rideId]);

  const fetchSurveyData = async () => {
    try {
      setLoading(true);

      // Get current user
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      setCurrentUserId(session.user.id);

      // Fetch survey (use maybeSingle so we can create one if missing)
      let { data: surveyData } = await supabase
        .from('ride_attendance_surveys')
        .select(`
          *,
          ride_attendance_responses(respondent_user_id)
        `)
        .eq('ride_id', rideId)
        .maybeSingle();

      // If no survey exists, create one on-the-fly
      if (!surveyData) {
        const { count: memberCount } = await supabase
          .from('ride_members')
          .select('*', { count: 'exact', head: true })
          .eq('ride_id', rideId)
          .eq('status', 'joined');

        if (!memberCount) {
          toast.error('No members found for this ride');
          return;
        }

        // Get event time for deadline calculation
        const { data: rideData } = await supabase
          .from('ride_groups')
          .select('events(date_time)')
          .eq('id', rideId)
          .single();

        const eventTime = rideData?.events
          ? new Date((rideData.events as any).date_time)
          : new Date();
        // Deadline: max of (event_time + 48h) or (now + 48h)
        const fromEvent = new Date(eventTime.getTime() + 48 * 60 * 60 * 1000);
        const fromNow = new Date(Date.now() + 48 * 60 * 60 * 1000);
        const deadline = fromEvent > fromNow ? fromEvent : fromNow;

        const { data: newSurvey, error: createError } = await supabase
          .from('ride_attendance_surveys')
          .insert({
            ride_id: rideId,
            survey_status: 'in_progress' as const,
            survey_sent_at: new Date().toISOString(),
            survey_deadline: deadline.toISOString(),
            total_members: memberCount,
            responses_received: 0,
          })
          .select(`
            *,
            ride_attendance_responses(respondent_user_id)
          `)
          .single();

        if (createError || !newSurvey) {
          toast.error('Failed to create survey');
          return;
        }

        surveyData = newSurvey;
      }

      setSurvey(surveyData);
      setRespondents(
        surveyData.ride_attendance_responses?.map((r: any) => r.respondent_user_id) || []
      );

      // Fetch ride members
      const { data: membersData, error: membersError } = await supabase
        .from('ride_members')
        .select(`
          user_id,
          profiles:user_id(name, photo)
        `)
        .eq('ride_id', rideId)
        .eq('status', 'joined');

      if (membersError) throw membersError;

      setMembers(membersData || []);
    } catch (error) {
      toast.error('Failed to load survey');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleMember = (userId: string) => {
    const newSelected = new Set(selectedUserIds);
    if (newSelected.has(userId)) {
      newSelected.delete(userId);
    } else {
      newSelected.add(userId);
    }
    setSelectedUserIds(newSelected);
  };

  const handleSubmit = async () => {
    if (!survey || !currentUserId) return;

    try {
      setSubmitting(true);

      // Insert response
      const { error: responseError } = await supabase
        .from('ride_attendance_responses')
        .insert({
          survey_id: survey.id,
          ride_id: rideId,
          respondent_user_id: currentUserId,
          attended_user_ids: Array.from(selectedUserIds),
        });

      if (responseError) throw responseError;

      const ratings = Array.from(selectedUserIds)
        .filter((id) => id !== currentUserId && stars[id])
        .map((id) => ({ ride_id: rideId, rater_user_id: currentUserId, rated_user_id: id, rating: stars[id] }));
      if (ratings.length > 0) {
        const { error: ratingError } = await supabase.from('user_ratings').insert(ratings);
        if (ratingError) toast.error('Your ratings were not saved');
      }

      // The database counts the answers and settles the ride once half the
      // riders have given one (trg_count_attendance_answer).

      // Check if user marked themselves as attended
      if (selectedUserIds.has(currentUserId)) {
        // Fetch ride details to determine payer/driver
        const { data: rideData } = await supabase
          .from('ride_groups')
          .select(`
            travel_mode,
            events(name),
            uber_payments(id),
            ride_members(user_id, role, willing_to_pay, profiles(id, name, photo, program))
          `)
          .eq('id', rideId)
          .single();
        
        if (rideData) {
          // Determine who should enter payment
          const payerCandidate = rideData.ride_members.find((m: any) => m.willing_to_pay);
          const driver = rideData.ride_members.find((m: any) => m.role === 'driver');
          
          const shouldEnterPayment = 
            (payerCandidate?.user_id === currentUserId) || 
            (driver?.user_id === currentUserId && rideData.travel_mode === 'Carpool (Student Driver)');
          
          if (shouldEnterPayment && rideData.uber_payments.length === 0) {
            // Store ride details and open payment dialog
            setRideDetails(rideData);
            setShowPaymentDialog(true);
            toast.success('Thanks. Now enter what the ride cost.');
            onOpenChange(false);
            onSubmitted?.();
            return;
          }
        }
      }

      toast.success('Thanks. That helps everyone trust the ratings.');
      onOpenChange(false);
      onSubmitted?.();
    } catch (error) {
      toast.error(errorMessage(error, 'Could not save your answer'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>One moment...</DialogTitle>
            <DialogDescription>Loading who was in the ride</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (survey && (survey.survey_status === 'completed' || respondents.includes(currentUserId))) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{respondents.includes(currentUserId) ? "You've answered this one" : "This one is settled"}</DialogTitle>
            <DialogDescription>
              {respondents.length} of {survey.total_members} riders said who came. Thanks for keeping the ratings honest.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  if (!survey) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Survey Not Found</DialogTitle>
            <DialogDescription>
              This survey is no longer available.
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Who showed up?</DialogTitle>
          <DialogDescription>
            Tick everyone who was in the ride to {eventName}, including you
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Progress Info */}
          <div className="flex items-center justify-between text-sm bg-muted/50 p-3 rounded-lg">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">
                {survey.responses_received} of {survey.total_members} responded
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <span className="text-muted-foreground">
                {formatDistanceToNow(new Date(survey.survey_deadline), { addSuffix: true })}
              </span>
            </div>
          </div>

          {/* Members List */}
          <div className="space-y-2">
            {members.map((member) => {
              const hasResponded = respondents.includes(member.user_id);
              const isCurrentUser = member.user_id === currentUserId;
              
              return (
                <div key={member.user_id} className="rounded-lg border bg-card p-3 has-[[data-state=checked]]:border-primary">
                  <label className="flex cursor-pointer items-center gap-3">
                    <Checkbox
                      checked={selectedUserIds.has(member.user_id)}
                      onCheckedChange={() => handleToggleMember(member.user_id)}
                    />
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={member.profiles.photo || undefined} alt="" />
                      <AvatarFallback>{initials(member.profiles.name)}</AvatarFallback>
                    </Avatar>
                    <span className="flex-1">
                      <span className="block font-medium">
                        {member.profiles.name}
                        {isCurrentUser && " (you)"}
                      </span>
                      {hasResponded && <span className="block text-xs text-muted-foreground">Has answered</span>}
                    </span>
                  </label>
                  {selectedUserIds.has(member.user_id) && !isCurrentUser && (
                    <StarRating
                      name={member.profiles.name}
                      value={stars[member.user_id] ?? 0}
                      onChange={(value) => setStars({ ...stars, [member.user_id]: value })}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Submit Button */}
          <Button
            onClick={handleSubmit}
            disabled={submitting || selectedUserIds.size === 0}
            className="w-full"
          >
            {submitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              'Save'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>

    {showPaymentDialog && rideDetails && (
      <PostRidePaymentDialog
        open={showPaymentDialog}
        onOpenChange={setShowPaymentDialog}
        rideId={rideId}
        members={rideDetails.ride_members.map((m: any) => ({
          id: m.user_id,
          name: m.profiles.name,
          photo: m.profiles.photo,
          program: m.profiles.program,
        }))}
        currentUserId={currentUserId}
        travelMode={rideDetails.travel_mode}
        eventName={rideDetails.events.name}
      />
    )}
    </>
  );
};
