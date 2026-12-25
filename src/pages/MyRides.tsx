import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, DollarSign } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AttendanceSurveyDialog } from "@/components/AttendanceSurveyDialog";
import { useMember } from "@/components/MembersOnly";
import { Navigation } from "@/components/Navigation";
import { PaymentConfirmationCard } from "@/components/PaymentConfirmationCard";
import { RideCard } from "@/components/RideCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useRideUpdates } from "@/hooks/useRideUpdates";
import { fetchMyRides, fetchOwed } from "@/lib/rides";

/** Rides that ended and still need this user to say who came. */
const fetchSurveys = async (userId: string) => {
  const { data, error } = await supabase
    .from("ride_attendance_surveys")
    .select("id, ride_id, ride_groups!inner(events!inner(name), ride_members!inner(user_id)), ride_attendance_responses(respondent_user_id)")
    .eq("ride_groups.ride_members.user_id", userId)
    .in("survey_status", ["pending", "in_progress"])
    .gt("survey_deadline", new Date().toISOString());
  if (error) throw error;
  return data
    .filter((s) => !s.ride_attendance_responses.some((r) => r.respondent_user_id === userId))
    .map((s) => ({ id: s.id, rideId: s.ride_id, eventName: s.ride_groups.events.name }));
};

const PAST_SHOWN = 5;

const MyRides = () => {
  const { userId, isBerkeley } = useMember();
  const [survey, setSurvey] = useState<{ rideId: string; eventName: string } | null>(null);
  const [showAllPast, setShowAllPast] = useState(false);

  const rides = useQuery({ queryKey: ["my-rides", userId], queryFn: () => fetchMyRides(userId) });
  const owed = useQuery({ queryKey: ["owed", userId], queryFn: () => fetchOwed(userId) });
  const surveys = useQuery({ queryKey: ["surveys", userId], queryFn: () => fetchSurveys(userId) });

  const refresh = () => {
    rides.refetch();
    owed.refetch();
    surveys.refetch();
  };
  useRideUpdates({ userId }, refresh);

  const { upcoming = [], past = [] } = rides.data ?? {};
  const failed = rides.isError || owed.isError || surveys.isError;

  return (
    <div className="min-h-screen bg-background pb-24">
      <div className="container mx-auto max-w-4xl space-y-8 px-4 py-6">
        <div>
          <h1 className="text-3xl font-bold text-primary">My rides</h1>
          <p className="mt-1 text-muted-foreground">Where you're going, and what is left to settle</p>
        </div>

        {failed && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm">
            Part of this page didn't load.{" "}
            <button type="button" onClick={refresh} className="font-semibold underline underline-offset-2">
              Try again
            </button>
          </p>
        )}

        {!!owed.data?.length && (
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
              <DollarSign className="h-5 w-5" aria-hidden="true" />
              To pay back
            </h2>
            <div className="space-y-3">
              {owed.data.map((fare) => (
                <PaymentConfirmationCard key={fare.id} fare={fare} userId={userId} onConfirmed={owed.refetch} />
              ))}
            </div>
          </section>
        )}

        {!!surveys.data?.length && (
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-xl font-semibold">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              Who came?
            </h2>
            <div className="space-y-3">
              {surveys.data.map((s) => (
                <Card key={s.id}>
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div>
                      <p className="font-medium">{s.eventName}</p>
                      <p className="text-sm text-muted-foreground">Tick the people who showed up. It takes ten seconds.</p>
                    </div>
                    <Button size="sm" onClick={() => setSurvey(s)}>
                      Answer
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="mb-3 text-xl font-semibold">Coming up</h2>
          {rides.isLoading ? (
            <div className="space-y-4" aria-label="Loading rides">
              {[1, 2].map((i) => (
                <div key={i} className="h-32 animate-pulse rounded-lg bg-muted" />
              ))}
            </div>
          ) : upcoming.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center">
                <p className="text-muted-foreground">You have no rides coming up.</p>
                {isBerkeley && (
                  <Button asChild className="mt-4">
                    <Link to="/events">Find one</Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {upcoming.map((ride) => (
                <RideCard key={ride.id} ride={ride} />
              ))}
            </div>
          )}
        </section>

        {past.length > 0 && (
          <section>
            <h2 className="mb-3 text-xl font-semibold">Past rides</h2>
            <div className="space-y-4">
              {(showAllPast ? past : past.slice(0, PAST_SHOWN)).map((ride) => (
                <RideCard key={ride.id} ride={ride} />
              ))}
            </div>
            {past.length > PAST_SHOWN && !showAllPast && (
              <Button variant="outline" className="mt-4 w-full" onClick={() => setShowAllPast(true)}>
                Show all {past.length}
              </Button>
            )}
          </section>
        )}
      </div>

      {survey && (
        <AttendanceSurveyDialog
          open
          onOpenChange={(open) => !open && setSurvey(null)}
          rideId={survey.rideId}
          eventName={survey.eventName}
          onSubmitted={refresh}
        />
      )}

      <Navigation />
    </div>
  );
};

export default MyRides;
