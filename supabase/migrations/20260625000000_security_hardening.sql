-- ============================================================================
-- Security hardening (Feb 2026 audit, server-side items)
--   #4  Rate limiting on rides / messages / payments / invites / events
--   #6  Invite-token security (no token enumeration, server-side validation,
--       atomic single-use accounting)
--   #7  Admin access control (hardened, non-recursive RLS + search_path-safe
--       has_role)
-- See SECURITY.md for the rationale on #5 (CSRF) and #8 (session storage).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- #4  RATE LIMITING
-- ----------------------------------------------------------------------------
-- A single append-only log of rate-limited actions. Only SECURITY DEFINER
-- functions (and the service role) ever touch it, so RLS is on with no policies.
CREATE TABLE IF NOT EXISTS public.rate_limit_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL,
  action     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_user_action_time
  ON public.rate_limit_log (user_id, action, created_at DESC);

ALTER TABLE public.rate_limit_log ENABLE ROW LEVEL SECURITY;

-- Records one action for `_user_id` and raises when the user has already
-- performed `_max` of that action within `_window`. Runs as definer so it works
-- regardless of the caller's RLS context (including service-role inserts from
-- edge functions).
CREATE OR REPLACE FUNCTION public.enforce_rate_limit(
  _user_id uuid,
  _action  text,
  _max     integer,
  _window  interval
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_count integer;
BEGIN
  IF _user_id IS NULL THEN
    RAISE EXCEPTION 'Rate limit: missing user id' USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*) INTO recent_count
  FROM public.rate_limit_log
  WHERE user_id = _user_id
    AND action = _action
    AND created_at > now() - _window;

  IF recent_count >= _max THEN
    RAISE EXCEPTION 'Rate limit exceeded for "%": max % per %', _action, _max, _window
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.rate_limit_log (user_id, action) VALUES (_user_id, _action);

  -- Opportunistically garbage-collect old rows (~1% of calls) to keep the
  -- table small without adding a delete to every write.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_log WHERE created_at < now() - interval '1 day';
  END IF;
END;
$$;

-- Per-table BEFORE INSERT triggers. Limits apply to direct client inserts (RLS
-- path) AND service-role inserts from edge functions, since both fire triggers.

CREATE OR REPLACE FUNCTION public.rl_ride_groups()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.enforce_rate_limit(NEW.created_by, 'create_ride', 10, interval '1 hour');
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.rl_ride_messages()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.enforce_rate_limit(NEW.user_id, 'send_message', 30, interval '1 minute');
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.rl_uber_payments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.enforce_rate_limit(NEW.payer_user_id, 'create_payment', 20, interval '1 hour');
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.rl_ride_invites()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.enforce_rate_limit(NEW.created_by, 'create_invite', 20, interval '1 hour');
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.rl_events()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.enforce_rate_limit(NEW.created_by, 'create_event', 10, interval '1 hour');
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_rl_ride_groups   ON public.ride_groups;
DROP TRIGGER IF EXISTS trg_rl_ride_messages ON public.ride_group_messages;
DROP TRIGGER IF EXISTS trg_rl_uber_payments ON public.uber_payments;
DROP TRIGGER IF EXISTS trg_rl_ride_invites  ON public.ride_invites;
DROP TRIGGER IF EXISTS trg_rl_events        ON public.events;

CREATE TRIGGER trg_rl_ride_groups   BEFORE INSERT ON public.ride_groups
  FOR EACH ROW EXECUTE FUNCTION public.rl_ride_groups();
CREATE TRIGGER trg_rl_ride_messages BEFORE INSERT ON public.ride_group_messages
  FOR EACH ROW EXECUTE FUNCTION public.rl_ride_messages();
CREATE TRIGGER trg_rl_uber_payments BEFORE INSERT ON public.uber_payments
  FOR EACH ROW EXECUTE FUNCTION public.rl_uber_payments();
CREATE TRIGGER trg_rl_ride_invites  BEFORE INSERT ON public.ride_invites
  FOR EACH ROW EXECUTE FUNCTION public.rl_ride_invites();
CREATE TRIGGER trg_rl_events        BEFORE INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.rl_events();


-- ----------------------------------------------------------------------------
-- #6  INVITE-TOKEN SECURITY
-- ----------------------------------------------------------------------------
-- Previously: "Anyone can view invites" USING (true) let any client enumerate
-- every invite token, and validation / single-use accounting happened in the
-- browser (bypassable, race-prone). Lock the table down and move all of it into
-- SECURITY DEFINER RPCs.

DROP POLICY IF EXISTS "Anyone can view invites" ON public.ride_invites;

CREATE POLICY "Ride members and creators can view invites"
ON public.ride_invites
FOR SELECT
TO authenticated
USING (
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM public.ride_members
    WHERE ride_members.ride_id = ride_invites.ride_id
      AND ride_members.user_id = auth.uid()
  )
);

-- Admin dashboard (OverviewTab / SystemTab) lists invites across all rides.
-- Permissive SELECT policies are OR'd, so this stacks with the policy above.
CREATE POLICY "Admins can view all invites"
ON public.ride_invites
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

-- Read-only preview of an invite for the auth/onboarding screens. Returns
-- display fields and a validity reason without exposing the ride_invites table
-- to enumeration. Token is unguessable (UUID), so anon execute is acceptable.
CREATE OR REPLACE FUNCTION public.get_invite_preview(_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inv    public.ride_invites%ROWTYPE;
  ride   public.ride_groups%ROWTYPE;
  ev     public.events%ROWTYPE;
  status text := 'valid';
BEGIN
  SELECT * INTO inv FROM public.ride_invites WHERE invite_token = _token;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'invalid');
  END IF;

  SELECT * INTO ride FROM public.ride_groups WHERE id = inv.ride_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'invalid');
  END IF;

  SELECT * INTO ev FROM public.events WHERE id = ride.event_id;

  IF inv.expires_at < now() THEN
    status := 'expired';
  ELSIF inv.max_uses IS NOT NULL AND inv.use_count >= inv.max_uses THEN
    status := 'used_up';
  ELSIF ride.departure_time < now() THEN
    status := 'departed';
  END IF;

  RETURN jsonb_build_object(
    'valid',             status = 'valid',
    'reason',            status,
    'ride_id',           inv.ride_id,
    'inviter_name',      inv.inviter_name,
    'invited_email',     inv.invited_email,
    'departure_time',    ride.departure_time,
    'event_id',          ride.event_id,
    'capacity',          ride.capacity,
    'event_name',        ev.name,
    'event_destination', ev.destination
  );
END;
$$;

-- Atomically validate and redeem an invite for the current user: checks expiry,
-- max-uses, target-email match, ride departure and capacity, then joins the
-- ride, grants event access, flags external users, and increments use_count --
-- all under a row lock so the single-use limit can't be raced.
CREATE OR REPLACE FUNCTION public.redeem_ride_invite(_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inv          public.ride_invites%ROWTYPE;
  ride         public.ride_groups%ROWTYPE;
  uid          uuid := auth.uid();
  uemail       text;
  member_count integer;
  is_external  boolean;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'unauthenticated');
  END IF;

  SELECT email INTO uemail FROM public.profiles WHERE id = uid;

  -- Lock the invite row so the use_count check + increment is atomic.
  SELECT * INTO inv FROM public.ride_invites WHERE invite_token = _token FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  IF inv.expires_at < now() THEN
    RETURN jsonb_build_object('success', false, 'reason', 'expired');
  END IF;

  IF inv.max_uses IS NOT NULL AND inv.use_count >= inv.max_uses THEN
    RETURN jsonb_build_object('success', false, 'reason', 'used_up');
  END IF;

  IF inv.invited_email IS NOT NULL
     AND lower(trim(inv.invited_email)) <> lower(trim(coalesce(uemail, ''))) THEN
    RETURN jsonb_build_object('success', false, 'reason', 'email_mismatch',
                              'invited_email', inv.invited_email);
  END IF;

  SELECT * INTO ride FROM public.ride_groups WHERE id = inv.ride_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid');
  END IF;

  IF ride.departure_time < now() THEN
    RETURN jsonb_build_object('success', false, 'reason', 'departed');
  END IF;

  -- Already a member? Treat as success (idempotent), no extra use counted.
  IF EXISTS (SELECT 1 FROM public.ride_members
             WHERE ride_id = inv.ride_id AND user_id = uid) THEN
    RETURN jsonb_build_object('success', true, 'reason', 'already_member',
                              'ride_id', inv.ride_id);
  END IF;

  SELECT count(*) INTO member_count
  FROM public.ride_members WHERE ride_id = inv.ride_id;
  IF ride.capacity IS NOT NULL AND member_count >= ride.capacity THEN
    RETURN jsonb_build_object('success', false, 'reason', 'full');
  END IF;

  -- Non-Berkeley users are scoped to the ride they were invited to (matches
  -- the existing app behaviour and the ride_members RLS policy).
  is_external := coalesce(uemail, '') NOT ILIKE '%@berkeley.edu';
  IF is_external THEN
    UPDATE public.profiles
      SET is_invited_user = true, invited_via_ride_id = inv.ride_id
      WHERE id = uid;
  END IF;

  INSERT INTO public.ride_members (ride_id, user_id, status, role, willing_to_pay)
  VALUES (inv.ride_id, uid, 'joined', NULL, false);

  INSERT INTO public.event_access (user_id, event_id, granted_via_ride_id)
  VALUES (uid, ride.event_id, inv.ride_id);

  UPDATE public.ride_invites SET use_count = use_count + 1 WHERE id = inv.id;

  RETURN jsonb_build_object('success', true, 'reason', 'joined', 'ride_id', inv.ride_id);
END;
$$;

REVOKE ALL ON FUNCTION public.get_invite_preview(text)  FROM PUBLIC;
REVOKE ALL ON FUNCTION public.redeem_ride_invite(text)  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_invite_preview(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_ride_invite(text) TO authenticated;


-- ----------------------------------------------------------------------------
-- #7  ADMIN ACCESS CONTROL
-- ----------------------------------------------------------------------------
-- Harden has_role against search_path hijacking (it is SECURITY DEFINER and
-- used by every admin RLS policy).
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
END;
$$;

-- Replace the self-referential user_roles management policy (which both risks
-- RLS recursion and let any authenticated user write roles via the permissive
-- subquery) with a definer-backed admin check. This is what prevents a user
-- from granting themselves 'admin'.
DROP POLICY IF EXISTS "Admins can manage roles" ON public.user_roles;
CREATE POLICY "Admins can manage roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));
