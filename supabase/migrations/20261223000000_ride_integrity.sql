-- ============================================================================
-- Ride integrity
--
-- Rules the screens assumed but the database never enforced, plus two dead ends:
-- a ride that an invited guest had joined could not be deleted at all, and
-- deleting any other ride told nobody.
-- ============================================================================

-- 1. One seat per person, one vote per spot, one confirmation per payment, one
--    answer per attendance check, one rating per companion and ride.
--    A double tap on "Join" used to take two seats.
CREATE UNIQUE INDEX IF NOT EXISTS ride_members_ride_user_key
  ON public.ride_members (ride_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS meeting_votes_ride_user_option_key
  ON public.meeting_votes (ride_id, user_id, vote_option);
CREATE UNIQUE INDEX IF NOT EXISTS payment_confirmations_payment_user_key
  ON public.payment_confirmations (uber_payment_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ride_attendance_responses_survey_user_key
  ON public.ride_attendance_responses (survey_id, respondent_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS user_ratings_ride_rater_rated_key
  ON public.user_ratings (ride_id, rater_user_id, rated_user_id);

-- 2. Two people tapping "Join" at the same moment cannot share the last seat.
CREATE OR REPLACE FUNCTION private.require_free_seat() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  seats integer;
BEGIN
  -- The lock makes simultaneous joins queue up behind each other.
  SELECT capacity INTO seats FROM public.ride_groups WHERE id = NEW.ride_id FOR UPDATE;
  IF seats IS NOT NULL
     AND (SELECT count(*) FROM public.ride_members WHERE ride_id = NEW.ride_id) >= seats THEN
    RAISE EXCEPTION 'This ride is full' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_require_free_seat ON public.ride_members;
CREATE TRIGGER trg_require_free_seat BEFORE INSERT ON public.ride_members
  FOR EACH ROW EXECUTE FUNCTION private.require_free_seat();

-- 3. Rides and events can be deleted even after a guest joined by invite.
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_invited_via_ride_id_fkey,
  ADD  CONSTRAINT profiles_invited_via_ride_id_fkey
       FOREIGN KEY (invited_via_ride_id) REFERENCES public.ride_groups(id) ON DELETE SET NULL;
ALTER TABLE public.event_access
  DROP CONSTRAINT IF EXISTS event_access_granted_via_ride_id_fkey,
  ADD  CONSTRAINT event_access_granted_via_ride_id_fkey
       FOREIGN KEY (granted_via_ride_id) REFERENCES public.ride_groups(id) ON DELETE SET NULL;
ALTER TABLE public.feedback_submissions
  DROP CONSTRAINT IF EXISTS feedback_submissions_ride_id_fkey,
  ADD  CONSTRAINT feedback_submissions_ride_id_fkey
       FOREIGN KEY (ride_id) REFERENCES public.ride_groups(id) ON DELETE SET NULL;

-- 4. Cancelling an upcoming ride tells the people in it. The notice carries no
--    ride_id, because notices tied to the ride are deleted with it.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'ride_cancelled';

CREATE OR REPLACE FUNCTION private.announce_cancelled_ride() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.departure_time > now() THEN
    INSERT INTO public.notifications (user_id, type, title, message)
    SELECT m.user_id, 'ride_cancelled', 'Ride cancelled',
           'Your ride' || coalesce(' to ' || (SELECT name FROM public.events WHERE id = OLD.event_id), '')
             || ' on ' || to_char(OLD.departure_time AT TIME ZONE 'America/Los_Angeles', 'FMDay, FMMonth FMDD')
             || ' was cancelled.'
      FROM public.ride_members m
     WHERE m.ride_id = OLD.id AND m.user_id IS DISTINCT FROM (SELECT auth.uid());
  END IF;
  RETURN OLD;
END;
$$;
DROP TRIGGER IF EXISTS trg_announce_cancelled_ride ON public.ride_groups;
CREATE TRIGGER trg_announce_cancelled_ride BEFORE DELETE ON public.ride_groups
  FOR EACH ROW EXECUTE FUNCTION private.announce_cancelled_ride();

REVOKE ALL ON FUNCTION private.require_free_seat()       FROM PUBLIC;
REVOKE ALL ON FUNCTION private.announce_cancelled_ride() FROM PUBLIC;

-- 5. A rating is average stars times how often the person showed up. The old join
--    ignored who was confirmed, so one rider turning up counted for everybody in
--    the car, and rides that had not happened yet counted as no-shows. Now only
--    rides whose group said who came are counted, person by person.
CREATE OR REPLACE FUNCTION public.get_user_ride_stats(user_uuid uuid)
RETURNS TABLE(total_rides bigint, completed_rides bigint, completion_percentage numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT EXISTS (SELECT 1 FROM public.ride_completions c
                    WHERE c.ride_id = m.ride_id AND c.user_id = m.user_id AND c.confirmed_by_consensus) AS came,
           EXISTS (SELECT 1 FROM public.ride_completions c WHERE c.ride_id = m.ride_id)
             OR EXISTS (SELECT 1 FROM public.ride_attendance_surveys s
                         WHERE s.ride_id = m.ride_id AND s.consensus_processed) AS checked
      FROM public.ride_members m
     WHERE m.user_id = user_uuid AND m.status = 'joined'
       AND (user_uuid = (SELECT auth.uid()) OR (SELECT private.is_berkeley()) OR private.rode_with(user_uuid))
  )
  SELECT count(*),
         count(*) FILTER (WHERE came),
         CASE WHEN count(*) FILTER (WHERE checked) = 0 THEN 0
              ELSE round(100.0 * count(*) FILTER (WHERE came) / count(*) FILTER (WHERE checked), 1) END
    FROM mine
$$;

-- 6. Bring meeting points saved before trg_sync_meeting_point in line with votes.
UPDATE public.ride_groups g
   SET meeting_point = w.winner
  FROM (SELECT ride_id, string_agg(vote_option, ' OR ' ORDER BY vote_option) AS winner
          FROM (SELECT ride_id, vote_option,
                       rank() OVER (PARTITION BY ride_id ORDER BY count(*) DESC) AS r
                  FROM public.meeting_votes GROUP BY ride_id, vote_option) t
         WHERE r = 1 GROUP BY ride_id) w
 WHERE w.ride_id = g.id AND g.meeting_point IS DISTINCT FROM w.winner;

-- 7. Open ride pages follow edits and new meeting points live.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'ride_groups') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_groups;
  END IF;
END $$;
