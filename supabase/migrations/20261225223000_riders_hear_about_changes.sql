-- ============================================================================
-- Riders hear about changes
--
-- Found while testing one ride with several people on the live site:
-- an open page showed someone joining at once, but never someone leaving, and a
-- new departure time or meeting point was only announced by email.
-- ============================================================================

-- 1. Open pages listen for changes to one ride, event or person. Postgres used to
--    announce a deleted row by its id alone, so that filter never matched. Naming
--    the whole row lets it match. Readers still receive nothing but the id.
ALTER TABLE public.ride_members          REPLICA IDENTITY FULL;
ALTER TABLE public.ride_groups           REPLICA IDENTITY FULL;
ALTER TABLE public.uber_payments         REPLICA IDENTITY FULL;
ALTER TABLE public.payment_confirmations REPLICA IDENTITY FULL;

-- 2. A new time or meeting point goes into the bell of everyone else in the ride.
ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'ride_updated';

CREATE OR REPLACE FUNCTION private.announce_changed_ride() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_time  boolean := NEW.departure_time IS DISTINCT FROM OLD.departure_time;
  new_place boolean := NEW.meeting_point IS DISTINCT FROM OLD.meeting_point AND NEW.meeting_point IS NOT NULL;
BEGIN
  IF NEW.departure_time <= now() OR NOT (new_time OR new_place) THEN RETURN NULL; END IF;

  -- Votes can move the meeting point a few times in a row. The latest notice says
  -- everything, so it replaces the ones nobody has read yet.
  DELETE FROM public.notifications
   WHERE ride_id = NEW.id AND type = 'ride_updated' AND NOT coalesce(read, false);

  INSERT INTO public.notifications (user_id, ride_id, type, title, message)
  SELECT m.user_id, NEW.id, 'ride_updated',
         CASE WHEN new_time AND new_place THEN 'Your ride changed'
              WHEN new_time THEN 'New departure time' ELSE 'New meeting point' END,
         'Your ride' || coalesce(' to ' || (SELECT name FROM public.events WHERE id = NEW.event_id), '')
           || ' leaves ' || to_char(NEW.departure_time AT TIME ZONE 'America/Los_Angeles', 'FMDay, FMMonth FMDD "at" FMHH12:MI AM') || '.'
           || coalesce(' Meet at ' || NEW.meeting_point || '.', '')
    FROM public.ride_members m
   WHERE m.ride_id = NEW.id AND m.status = 'joined' AND m.user_id IS DISTINCT FROM (SELECT auth.uid());
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_announce_changed_ride ON public.ride_groups;
CREATE TRIGGER trg_announce_changed_ride AFTER UPDATE OF departure_time, meeting_point ON public.ride_groups
  FOR EACH ROW EXECUTE FUNCTION private.announce_changed_ride();
REVOKE ALL ON FUNCTION private.announce_changed_ride() FROM PUBLIC;
