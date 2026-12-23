-- ============================================================================
-- Community access
--
-- The app promises "only berkeley.edu emails or invited guests". Until now that
-- was enforced in the browser only: the original policies used USING (true), so
-- any Google account (and, before anon grants were revoked, anyone at all) could
-- read every profile, chat and payment through the REST API.
--
-- After this migration:
--   * berkeley.edu accounts see events, rides and each other's profiles
--   * invited guests see only the rides they are in, and the people in them
--   * chats and payments are visible to the ride's own members (and admins)
--   * everyone else, including signed-in outsiders, sees nothing
--
-- The Berkeley check reads the verified email inside the signed session token,
-- never profiles.email, which users could edit.
-- ============================================================================

-- ---------------------------------------------------------------- 0. grants ---
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES    FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;

-- Users may edit only the descriptive parts of their own profile.
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT  UPDATE (name, photo, program, venmo_username, is_invited_user)
  ON public.profiles TO authenticated;

-- ------------------------------------------------------- 1. policy helpers ---
-- Kept outside the exposed schema so they are not callable over the REST API.
-- SECURITY DEFINER avoids policies on one table recursing into another's.
CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_berkeley() RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', '')) LIKE '%@berkeley.edu'
$$;

CREATE OR REPLACE FUNCTION private.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles
                 WHERE user_id = auth.uid() AND role = 'admin')
$$;

CREATE OR REPLACE FUNCTION private.in_ride(_ride uuid, _user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_members
                 WHERE ride_id = _ride AND user_id = _user)
$$;

CREATE OR REPLACE FUNCTION private.in_event(_event uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.event_access
                 WHERE event_id = _event AND user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.ride_members m
                 JOIN public.ride_groups g ON g.id = m.ride_id
                 WHERE g.event_id = _event AND m.user_id = auth.uid())
$$;

CREATE OR REPLACE FUNCTION private.rode_with(_other uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_members a
                 JOIN public.ride_members b ON b.ride_id = a.ride_id
                 WHERE a.user_id = auth.uid() AND b.user_id = _other)
$$;

CREATE OR REPLACE FUNCTION private.created_ride(_ride uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.ride_groups
                 WHERE id = _ride AND created_by = auth.uid())
$$;

CREATE OR REPLACE FUNCTION private.payment_ride(_payment uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ride_id FROM public.uber_payments WHERE id = _payment
$$;

CREATE OR REPLACE FUNCTION private.paid_by_me(_payment uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.uber_payments
                 WHERE id = _payment AND payer_user_id = auth.uid())
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO authenticated, service_role;

-- ------------------------------------------- 2. replace the open policies ---
-- Profiles
DROP POLICY IF EXISTS "Anyone can view profiles" ON public.profiles;
DROP POLICY IF EXISTS "Community can view profiles" ON public.profiles;
CREATE POLICY "Community can view profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT private.is_berkeley()) OR private.rode_with(id));

-- Follow the caller's own access instead of the view owner's.
ALTER VIEW public.public_profiles SET (security_invoker = true);

-- Events
DROP POLICY IF EXISTS "Anyone can view events" ON public.events;
DROP POLICY IF EXISTS "Authed users can create events" ON public.events;
DROP POLICY IF EXISTS "Creators can update events" ON public.events;
DROP POLICY IF EXISTS "Creators can delete events" ON public.events;
DROP POLICY IF EXISTS "Community can view events" ON public.events;
DROP POLICY IF EXISTS "Berkeley users can create events" ON public.events;
DROP POLICY IF EXISTS "Creators and admins can update events" ON public.events;
DROP POLICY IF EXISTS "Creators and admins can delete events" ON public.events;
CREATE POLICY "Community can view events" ON public.events
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR created_by = (SELECT auth.uid()) OR private.in_event(id));
CREATE POLICY "Berkeley users can create events" ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (SELECT private.is_berkeley()));
CREATE POLICY "Creators and admins can update events" ON public.events
  FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR (SELECT private.is_admin()));
CREATE POLICY "Creators and admins can delete events" ON public.events
  FOR DELETE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR (SELECT private.is_admin()));

-- Ride groups
DROP POLICY IF EXISTS "Anyone can view ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Authed users can create ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Creators can update ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Creators can delete ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Community can view ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Berkeley users can create ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Creators and admins can update ride groups" ON public.ride_groups;
DROP POLICY IF EXISTS "Creators and admins can delete ride groups" ON public.ride_groups;
CREATE POLICY "Community can view ride groups" ON public.ride_groups
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR created_by = (SELECT auth.uid())
         OR private.in_ride(id, (SELECT auth.uid())));
CREATE POLICY "Berkeley users can create ride groups" ON public.ride_groups
  FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND (SELECT private.is_berkeley()));
CREATE POLICY "Creators and admins can update ride groups" ON public.ride_groups
  FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR (SELECT private.is_admin()));
CREATE POLICY "Creators and admins can delete ride groups" ON public.ride_groups
  FOR DELETE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR (SELECT private.is_admin()));

-- Ride members. Guests join through redeem_ride_invite(), not directly.
DROP POLICY IF EXISTS "Anyone can view ride members" ON public.ride_members;
DROP POLICY IF EXISTS "Authed users can join rides" ON public.ride_members;
DROP POLICY IF EXISTS "Users can update their membership" ON public.ride_members;
DROP POLICY IF EXISTS "Community can view ride members" ON public.ride_members;
DROP POLICY IF EXISTS "Berkeley users can join or invite" ON public.ride_members;
CREATE POLICY "Community can view ride members" ON public.ride_members
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR user_id = (SELECT auth.uid())
         OR private.in_ride(ride_id, (SELECT auth.uid())));
CREATE POLICY "Berkeley users can join or invite" ON public.ride_members
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.is_berkeley())
    AND (user_id = (SELECT auth.uid())
         OR (status = 'invited' AND private.created_ride(ride_id)))
  );
CREATE POLICY "Users can update their membership" ON public.ride_members
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
REVOKE UPDATE ON public.ride_members FROM authenticated;
GRANT  UPDATE (status, role, willing_to_pay) ON public.ride_members TO authenticated;

-- Event access, interests, comments
DROP POLICY IF EXISTS "Anyone can view event access" ON public.event_access;
DROP POLICY IF EXISTS "Authed users can grant access" ON public.event_access;
DROP POLICY IF EXISTS "Community can view event access" ON public.event_access;
DROP POLICY IF EXISTS "Berkeley users can mark themselves attending" ON public.event_access;
CREATE POLICY "Community can view event access" ON public.event_access
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR user_id = (SELECT auth.uid()));
CREATE POLICY "Berkeley users can mark themselves attending" ON public.event_access
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT private.is_berkeley()));

DROP POLICY IF EXISTS "Anyone can view interests" ON public.event_interests;
DROP POLICY IF EXISTS "Users can express interest" ON public.event_interests;
DROP POLICY IF EXISTS "Community can view interests" ON public.event_interests;
CREATE POLICY "Community can view interests" ON public.event_interests
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR private.in_event(event_id));
CREATE POLICY "Users can express interest" ON public.event_interests
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
              AND ((SELECT private.is_berkeley()) OR private.in_event(event_id)));

DROP POLICY IF EXISTS "Anyone can view comments" ON public.event_comments;
DROP POLICY IF EXISTS "Authed users can comment" ON public.event_comments;
DROP POLICY IF EXISTS "Community can view comments" ON public.event_comments;
DROP POLICY IF EXISTS "Community can comment" ON public.event_comments;
CREATE POLICY "Community can view comments" ON public.event_comments
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR private.in_event(event_id));
CREATE POLICY "Community can comment" ON public.event_comments
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
              AND ((SELECT private.is_berkeley()) OR private.in_event(event_id)));

-- Notifications: only between people who share the ride
DROP POLICY IF EXISTS "System can create notifications" ON public.notifications;
DROP POLICY IF EXISTS "Ride members can notify each other" ON public.notifications;
CREATE POLICY "Ride members can notify each other" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
              OR (private.in_ride(ride_id, (SELECT auth.uid())) AND private.in_ride(ride_id, user_id)));

-- Chat: the ride's own members
DROP POLICY IF EXISTS "Anyone can view messages" ON public.ride_group_messages;
DROP POLICY IF EXISTS "Authed users can send messages" ON public.ride_group_messages;
DROP POLICY IF EXISTS "Ride members can read chat" ON public.ride_group_messages;
DROP POLICY IF EXISTS "Ride members can send chat" ON public.ride_group_messages;
CREATE POLICY "Ride members can read chat" ON public.ride_group_messages
  FOR SELECT TO authenticated
  USING (private.in_ride(ride_id, (SELECT auth.uid())) OR (SELECT private.is_admin()));
CREATE POLICY "Ride members can send chat" ON public.ride_group_messages
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.in_ride(ride_id, (SELECT auth.uid())));

-- Meeting point votes
DROP POLICY IF EXISTS "Anyone can view votes" ON public.meeting_votes;
DROP POLICY IF EXISTS "Users can vote" ON public.meeting_votes;
DROP POLICY IF EXISTS "Community can view votes" ON public.meeting_votes;
DROP POLICY IF EXISTS "Ride members can vote" ON public.meeting_votes;
CREATE POLICY "Community can view votes" ON public.meeting_votes
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR private.in_ride(ride_id, (SELECT auth.uid())));
CREATE POLICY "Ride members can vote" ON public.meeting_votes
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.in_ride(ride_id, (SELECT auth.uid())));

-- Payments
DROP POLICY IF EXISTS "Anyone can view payments" ON public.uber_payments;
DROP POLICY IF EXISTS "Users can create payments" ON public.uber_payments;
DROP POLICY IF EXISTS "Ride members can view payments" ON public.uber_payments;
DROP POLICY IF EXISTS "Ride members can create payments" ON public.uber_payments;
CREATE POLICY "Ride members can view payments" ON public.uber_payments
  FOR SELECT TO authenticated
  USING (private.in_ride(ride_id, (SELECT auth.uid())) OR (SELECT private.is_admin()));
CREATE POLICY "Ride members can create payments" ON public.uber_payments
  FOR INSERT TO authenticated
  WITH CHECK (payer_user_id = (SELECT auth.uid()) AND private.in_ride(ride_id, (SELECT auth.uid())));

DROP POLICY IF EXISTS "Anyone can view confirmations" ON public.payment_confirmations;
DROP POLICY IF EXISTS "Users can confirm" ON public.payment_confirmations;
DROP POLICY IF EXISTS "Ride members can view confirmations" ON public.payment_confirmations;
DROP POLICY IF EXISTS "Ride members can confirm" ON public.payment_confirmations;
CREATE POLICY "Ride members can view confirmations" ON public.payment_confirmations
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid())
         OR private.in_ride(private.payment_ride(uber_payment_id), (SELECT auth.uid()))
         OR (SELECT private.is_admin()));
CREATE POLICY "Ride members can confirm" ON public.payment_confirmations
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid())
              AND private.in_ride(private.payment_ride(uber_payment_id), (SELECT auth.uid())));

DROP POLICY IF EXISTS "System can create reminders" ON public.payment_reminders;
DROP POLICY IF EXISTS "Payers can create reminders" ON public.payment_reminders;
CREATE POLICY "Payers can create reminders" ON public.payment_reminders
  FOR INSERT TO authenticated
  WITH CHECK (private.paid_by_me(uber_payment_id)
              AND private.in_ride(private.payment_ride(uber_payment_id), user_id));

-- Attendance
DROP POLICY IF EXISTS "Anyone can view surveys" ON public.ride_attendance_surveys;
DROP POLICY IF EXISTS "Authed can create surveys" ON public.ride_attendance_surveys;
DROP POLICY IF EXISTS "Authed can update surveys" ON public.ride_attendance_surveys;
DROP POLICY IF EXISTS "Ride members can view surveys" ON public.ride_attendance_surveys;
DROP POLICY IF EXISTS "Ride members can create surveys" ON public.ride_attendance_surveys;
DROP POLICY IF EXISTS "Ride members can update surveys" ON public.ride_attendance_surveys;
CREATE POLICY "Ride members can view surveys" ON public.ride_attendance_surveys
  FOR SELECT TO authenticated
  USING (private.in_ride(ride_id, (SELECT auth.uid())) OR (SELECT private.is_admin()));
CREATE POLICY "Ride members can create surveys" ON public.ride_attendance_surveys
  FOR INSERT TO authenticated
  WITH CHECK (private.in_ride(ride_id, (SELECT auth.uid())));
CREATE POLICY "Ride members can update surveys" ON public.ride_attendance_surveys
  FOR UPDATE TO authenticated
  USING (private.in_ride(ride_id, (SELECT auth.uid())));

DROP POLICY IF EXISTS "Anyone can view responses" ON public.ride_attendance_responses;
DROP POLICY IF EXISTS "Users can respond" ON public.ride_attendance_responses;
DROP POLICY IF EXISTS "Ride members can view responses" ON public.ride_attendance_responses;
DROP POLICY IF EXISTS "Ride members can respond" ON public.ride_attendance_responses;
CREATE POLICY "Ride members can view responses" ON public.ride_attendance_responses
  FOR SELECT TO authenticated
  USING (private.in_ride(ride_id, (SELECT auth.uid())) OR (SELECT private.is_admin()));
CREATE POLICY "Ride members can respond" ON public.ride_attendance_responses
  FOR INSERT TO authenticated
  WITH CHECK (respondent_user_id = (SELECT auth.uid()) AND private.in_ride(ride_id, (SELECT auth.uid())));

-- Completions are written by process-attendance-consensus (service role) only.
DROP POLICY IF EXISTS "Anyone can view completions" ON public.ride_completions;
DROP POLICY IF EXISTS "Authed can create completions" ON public.ride_completions;
DROP POLICY IF EXISTS "Authed can update completions" ON public.ride_completions;
DROP POLICY IF EXISTS "Community can view completions" ON public.ride_completions;
CREATE POLICY "Community can view completions" ON public.ride_completions
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR user_id = (SELECT auth.uid()) OR private.rode_with(user_id));

DROP POLICY IF EXISTS "Anyone can view ratings" ON public.user_ratings;
DROP POLICY IF EXISTS "Users can rate" ON public.user_ratings;
DROP POLICY IF EXISTS "Community can view ratings" ON public.user_ratings;
DROP POLICY IF EXISTS "Riders can rate each other" ON public.user_ratings;
CREATE POLICY "Community can view ratings" ON public.user_ratings
  FOR SELECT TO authenticated
  USING ((SELECT private.is_berkeley()) OR rated_user_id = (SELECT auth.uid()) OR private.rode_with(rated_user_id));
CREATE POLICY "Riders can rate each other" ON public.user_ratings
  FOR INSERT TO authenticated
  WITH CHECK (rater_user_id = (SELECT auth.uid()) AND rated_user_id <> (SELECT auth.uid())
              AND private.in_ride(ride_id, (SELECT auth.uid())) AND private.in_ride(ride_id, rated_user_id));

-- Invites, email logs, feedback
DROP POLICY IF EXISTS "Authed users can create invites" ON public.ride_invites;
DROP POLICY IF EXISTS "Ride members can create invites" ON public.ride_invites;
CREATE POLICY "Ride members can create invites" ON public.ride_invites
  FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) AND private.in_ride(ride_id, (SELECT auth.uid())));

DROP POLICY IF EXISTS "Authed can view logs" ON public.email_notification_logs;
DROP POLICY IF EXISTS "Authed can create logs" ON public.email_notification_logs;
DROP POLICY IF EXISTS "Admins can view logs" ON public.email_notification_logs;
CREATE POLICY "Admins can view logs" ON public.email_notification_logs
  FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

-- The admin Feedback tab could only ever show the admin's own submissions.
DROP POLICY IF EXISTS "Users can submit feedback" ON public.feedback_submissions;
DROP POLICY IF EXISTS "Admins can view feedback" ON public.feedback_submissions;
DROP POLICY IF EXISTS "Admins can update feedback" ON public.feedback_submissions;
CREATE POLICY "Users can submit feedback" ON public.feedback_submissions
  FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "Admins can view feedback" ON public.feedback_submissions
  FOR SELECT TO authenticated USING ((SELECT private.is_admin()));
CREATE POLICY "Admins can update feedback" ON public.feedback_submissions
  FOR UPDATE TO authenticated USING ((SELECT private.is_admin()));

-- ------------------------------------------------------------ 3. functions ---
-- Sign-up dropped the student's program on the floor.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, name, email, program, is_invited_user)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NULLIF(NULLIF(NEW.raw_user_meta_data->>'program', ''), 'Not specified'),
    lower(NEW.email) NOT LIKE '%@berkeley.edu'
  );
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.get_user_ride_stats(uuid) SET search_path = public;
ALTER FUNCTION public.search_events(text)       SET search_path = public;

-- Keep the saved meeting point in step with the votes. The browser tried to do
-- this, but only the ride's creator is allowed to edit the ride, so votes from
-- anyone else never reached the My Rides card.
CREATE OR REPLACE FUNCTION private.sync_meeting_point() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  rid uuid := COALESCE(NEW.ride_id, OLD.ride_id);
BEGIN
  UPDATE public.ride_groups g
     SET meeting_point = w.winner
    FROM (SELECT string_agg(vote_option, ' OR ' ORDER BY vote_option) AS winner
            FROM (SELECT vote_option, rank() OVER (ORDER BY count(*) DESC) AS r
                    FROM public.meeting_votes WHERE ride_id = rid GROUP BY vote_option) t
           WHERE r = 1) w
   WHERE g.id = rid AND w.winner IS NOT NULL
     AND g.meeting_point IS DISTINCT FROM w.winner;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_sync_meeting_point ON public.meeting_votes;
CREATE TRIGGER trg_sync_meeting_point AFTER INSERT OR UPDATE OR DELETE ON public.meeting_votes
  FOR EACH ROW EXECUTE FUNCTION private.sync_meeting_point();

-- One cheap query for the scheduled check-in that stops the free-plan pause.
CREATE OR REPLACE FUNCTION public.keep_awake() RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = '' AS $$ SELECT now() $$;

-- Trigger and helper functions are not an API.
REVOKE ALL ON FUNCTION public.handle_new_user()  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rl_events()        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rl_ride_groups()   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rl_ride_invites()  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rl_ride_messages() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rl_uber_payments() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_rate_limit(uuid, text, integer, interval) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_user_ride_stats(uuid)       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.search_events(text)             FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_ride_invite(text)        FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_user_ride_stats(uuid)       TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_events(text)             TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.keep_awake()                    TO anon, authenticated, service_role;

-- ------------------------------------------------------------- 4. realtime ---
-- My Rides subscribes to these two, but they were never published.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['uber_payments', 'payment_confirmations'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                   WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END $$;
