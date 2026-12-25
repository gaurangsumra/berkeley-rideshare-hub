-- ============================================================================
-- Attendance, settled inside the database
--
-- "Who came?" used to depend on two edge functions that anyone on the internet
-- could call, one of which was never scheduled. The rules now live next to the
-- data: an answer is counted as it is saved, and the check-in job that keeps the
-- project awake also opens checks for recent rides and closes old ones.
-- ============================================================================

-- Confirms everyone a majority saw. On a tie, the person's own answer decides.
CREATE OR REPLACE FUNCTION private.settle_attendance(_survey uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  survey  public.ride_attendance_surveys%ROWTYPE;
  answers integer;
BEGIN
  SELECT * INTO survey FROM public.ride_attendance_surveys WHERE id = _survey FOR UPDATE;
  IF NOT FOUND OR survey.consensus_processed THEN RETURN; END IF;
  SELECT count(*) INTO answers FROM public.ride_attendance_responses WHERE survey_id = _survey;

  INSERT INTO public.ride_completions (ride_id, user_id, confirmed_by_consensus, vote_count, total_voters, completed_at)
  SELECT survey.ride_id, seen.user_id, true, seen.votes, answers, now()
    FROM (SELECT m.user_id, count(r.id) AS votes,
                 coalesce(bool_or(r.respondent_user_id = m.user_id), false) AS says_so
            FROM public.ride_members m
            LEFT JOIN public.ride_attendance_responses r
                   ON r.survey_id = _survey AND m.user_id = ANY (r.attended_user_ids)
           WHERE m.ride_id = survey.ride_id AND m.status = 'joined'
           GROUP BY m.user_id) seen
   WHERE (seen.votes * 2 > answers OR (seen.votes * 2 = answers AND seen.says_so))
     AND NOT EXISTS (SELECT 1 FROM public.ride_completions c
                      WHERE c.ride_id = survey.ride_id AND c.user_id = seen.user_id);

  -- Nobody answered: close it without holding that against anyone's rating.
  UPDATE public.ride_attendance_surveys
     SET survey_status = (CASE WHEN answers > 0 THEN 'completed' ELSE 'expired' END)::public.survey_status,
         consensus_processed = answers > 0, updated_at = now()
   WHERE id = _survey;
END;
$$;

-- Counts each answer, and settles the ride once half the riders have answered.
CREATE OR REPLACE FUNCTION private.count_attendance_answer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  answers integer;
  riders  integer;
BEGIN
  UPDATE public.ride_attendance_surveys s
     SET responses_received = (SELECT count(*) FROM public.ride_attendance_responses r WHERE r.survey_id = s.id)
   WHERE s.id = NEW.survey_id
  RETURNING s.responses_received INTO answers;
  SELECT count(*) INTO riders FROM public.ride_members WHERE ride_id = NEW.ride_id AND status = 'joined';
  IF answers * 2 >= riders THEN PERFORM private.settle_attendance(NEW.survey_id); END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_count_attendance_answer ON public.ride_attendance_responses;
CREATE TRIGGER trg_count_attendance_answer AFTER INSERT ON public.ride_attendance_responses
  FOR EACH ROW EXECUTE FUNCTION private.count_attendance_answer();

-- Riders open a check after the ride and answer it. Everything else is ours.
DROP POLICY IF EXISTS "Ride members can update surveys" ON public.ride_attendance_surveys;
DROP POLICY IF EXISTS "Ride members can create surveys" ON public.ride_attendance_surveys;
CREATE POLICY "Ride members can create surveys" ON public.ride_attendance_surveys
  FOR INSERT TO authenticated
  WITH CHECK (private.in_ride(ride_id, (SELECT auth.uid()))
              AND survey_status IN ('pending', 'in_progress')
              AND NOT coalesce(consensus_processed, false)
              AND EXISTS (SELECT 1 FROM public.ride_groups g WHERE g.id = ride_id AND g.departure_time < now()));

-- The scheduled check-in (netlify/functions/keep-awake.ts). Anyone may call it:
-- it takes no input, returns only the time, and running it twice changes nothing.
CREATE OR REPLACE FUNCTION public.keep_awake() RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  WITH opened AS (
    INSERT INTO public.ride_attendance_surveys (ride_id, survey_status, survey_sent_at, survey_deadline, total_members, responses_received)
    SELECT g.id, 'in_progress', now(), now() + interval '48 hours', count(*), 0
      FROM public.ride_groups g
      JOIN public.events e ON e.id = g.event_id
      JOIN public.ride_members m ON m.ride_id = g.id AND m.status = 'joined'
     WHERE e.date_time BETWEEN now() - interval '3 days' AND now() - interval '2 hours'
       AND g.departure_time < now()
     GROUP BY g.id HAVING count(*) > 1
    ON CONFLICT (ride_id) DO NOTHING
    RETURNING id, ride_id
  )
  INSERT INTO public.notifications (user_id, ride_id, type, title, message, metadata)
  SELECT m.user_id, o.ride_id, 'attendance_survey', 'Who came?',
         'Your ride to ' || e.name || ' is over. Say who was there and rate them.',
         jsonb_build_object('survey_id', o.id)
    FROM opened o
    JOIN public.ride_groups g ON g.id = o.ride_id
    JOIN public.events e ON e.id = g.event_id
    JOIN public.ride_members m ON m.ride_id = o.ride_id AND m.status = 'joined';

  PERFORM private.settle_attendance(id) FROM public.ride_attendance_surveys
    WHERE survey_status IN ('pending', 'in_progress') AND survey_deadline < now();
  RETURN now();
END;
$$;

REVOKE ALL ON FUNCTION private.settle_attendance(uuid)      FROM PUBLIC;
REVOKE ALL ON FUNCTION private.count_attendance_answer()    FROM PUBLIC;
REVOKE ALL ON FUNCTION public.keep_awake()                  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.keep_awake() TO anon, authenticated, service_role;
