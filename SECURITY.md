# Security notes

This documents how the server-side items from the Feb 2026 code audit are
addressed. Client-side items (typing, a11y, unused deps) were resolved earlier.

## #4 Rate limiting — implemented

Migration `supabase/migrations/20260625000000_security_hardening.sql` adds a
`rate_limit_log` table and an `enforce_rate_limit(user, action, max, window)`
SECURITY DEFINER function. `BEFORE INSERT` triggers enforce per-user limits on:

| Action            | Table                  | Limit            |
|-------------------|------------------------|------------------|
| `create_ride`     | `ride_groups`          | 10 / hour        |
| `send_message`    | `ride_group_messages`  | 30 / minute      |
| `create_payment`  | `uber_payments`        | 20 / hour        |
| `create_invite`   | `ride_invites`         | 20 / hour        |
| `create_event`    | `events`               | 10 / hour        |

Because the limits live in DB triggers, they apply to both direct client
inserts (RLS path) and service-role inserts from edge functions. Email sends in
`send-ride-invite` are covered transitively: every send first inserts a
`ride_invites` row, so the `create_invite` limit caps outbound invite email.

## #5 CSRF — mitigated via origin allowlist (classic CSRF N/A)

Supabase sends auth as a `Bearer` token in the `Authorization` header, not a
cookie. Browsers don't attach that header on cross-site requests, so classic
cookie-riding CSRF doesn't apply. The real exposure was edge functions
returning `Access-Control-Allow-Origin: *`. `supabase/functions/_shared/cors.ts`
replaces the wildcard with an allowlist (`ALLOWED_ORIGINS` env var, with
local/deploy defaults); state-changing functions (`send-ride-invite`,
`send-ride-notification`, `growth-insights`) reject disallowed browser origins
and never reflect `*`. Set `ALLOWED_ORIGINS` in the Supabase project to the
production domain(s) before launch.

## #6 Invite-token security — implemented

Previously `ride_invites` had a `USING (true)` SELECT policy (any client could
enumerate every token) and expiry / single-use checks ran in the browser
(bypassable, race-prone). Now:

- SELECT is restricted to the invite creator, ride members, and admins.
- `get_invite_preview(token)` (SECURITY DEFINER) returns display data + a
  validity reason without exposing the table.
- `redeem_ride_invite(token)` (SECURITY DEFINER) does all validation
  server-side — expiry, max-uses, target-email match, departure, capacity —
  and joins the ride, grants event access, and increments `use_count` under a
  `FOR UPDATE` row lock so single-use can't be raced.

Tokens are unguessable UUIDs. They still travel in the URL; if referer leakage
becomes a concern, switch the invite link to a `#fragment` (never sent to the
server/referer) or a short-lived POST exchange.

## #7 Admin access control — hardened

Admin data access already used `has_role(auth.uid(), 'admin')` RLS policies.
The migration additionally:

- pins `has_role` to `SET search_path = public` (it's SECURITY DEFINER; this
  blocks search-path hijacking), and
- replaces the self-referential `user_roles` management policy with a
  definer-backed admin check, closing a path where a user could write their own
  role row and self-escalate to admin.

Edge functions that expose admin data (`growth-insights`) verify the caller's
JWT and `has_role(..., 'admin')` server-side before returning anything.

## #8 Session storage in localStorage — accepted trade-off

Supabase stores the session in `localStorage` by default. Moving to
`HttpOnly` cookies would defend against token theft via XSS but requires a
cookie-based auth proxy and reintroduces real CSRF surface (mitigated under #5).
For a campus app with no high-value secrets, the default is retained; the
priority defense is preventing XSS in the first place (React escapes by
default; avoid `dangerouslySetInnerHTML`). Revisit if the app handles payments
directly rather than via Venmo deep links.
