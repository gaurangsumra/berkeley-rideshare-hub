import { siteFor } from '../_shared/cors.ts';
import { sendEmail } from '../_shared/email.ts';
import { berkeleyTime, isUuid, Refusal, serveUsers } from '../_shared/server.ts';

// POST { rideId, recipientEmail? }
//
// Creates a link into one ride. It works once, for three days, and only for the
// address it was made for, if there is one. Someone who already has an account
// gets an invitation inside the app instead.

interface RideRow {
  departure_time: string;
  capacity: number | null;
  events: { name: string } | null;
  ride_members: { user_id: string; profiles: { name: string } | null }[];
}

const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;

serveUsers(async (req, db, caller) => {
  const { rideId, recipientEmail } = await req.json().catch(() => ({}));
  if (!isUuid(rideId)) throw new Refusal('Unknown ride');
  const email = typeof recipientEmail === 'string' ? recipientEmail.trim().toLowerCase() : '';
  if (email && (email.length > 254 || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email))) throw new Refusal('That email address does not look right');

  const { data: ride, error } = await db
    .from('ride_groups')
    .select('departure_time, capacity, events(name), ride_members(user_id, profiles:user_id(name))')
    .eq('id', rideId)
    .maybeSingle<RideRow>();
  if (error) throw error;
  const me = ride?.ride_members.find((r) => r.user_id === caller.id);
  if (!ride || !me) throw new Refusal('Only people in this ride can invite others', 403);
  if (Date.parse(ride.departure_time) < Date.now()) throw new Refusal('This ride has already left');
  if (ride.capacity !== null && ride.ride_members.length >= ride.capacity) throw new Refusal('This ride is full');

  const inviter = me.profiles?.name ?? 'A Berkeley student';
  const event = ride.events?.name ?? 'an event';
  const invitation = (url: string, label: string) => ({
    subject: `${inviter} invited you to share a ride to ${event}`,
    lines: [`It leaves ${berkeleyTime(ride.departure_time)}.`, 'Berkeley Rides is where Berkeley students share rides to off-campus events and split the cost.'],
    button: { label, url },
  });

  if (email) {
    const { data: known } = await db.from('profiles').select('id').eq('email', email).maybeSingle();
    if (known) {
      if (ride.ride_members.some((r) => r.user_id === known.id)) throw new Refusal('They are already in this ride');
      const { error: inviteError } = await db.from('ride_members').insert({ ride_id: rideId, user_id: known.id, status: 'invited' });
      if (inviteError) throw inviteError;
      await db.from('notifications').insert({
        user_id: known.id, ride_id: rideId, type: 'ride_invite', title: 'Ride invitation', message: `${inviter} invited you to a ride to ${event}`,
      });
      const { sent } = await sendEmail([email], invitation(`${siteFor(req)}/rides/${rideId}`, 'Answer the invite'));
      return { success: true, existingUser: true, emailSent: sent };
    }
  }

  const token = crypto.randomUUID();
  const { error: insertError } = await db.from('ride_invites').insert({
    ride_id: rideId,
    invite_token: token,
    created_by: caller.id,
    inviter_name: inviter,
    invited_email: email || null,
    max_uses: 1,
    expires_at: new Date(Date.now() + THREE_DAYS).toISOString(),
  });
  if (insertError) {
    if (/rate limit|too many/i.test(insertError.message)) throw new Refusal('You have made a lot of invites. Try again in an hour.', 429);
    throw insertError;
  }

  const inviteLink = `${siteFor(req)}/auth?invite=${token}`;
  const { sent } = email ? await sendEmail([email], invitation(inviteLink, 'Join the ride')) : { sent: false };
  return { success: true, inviteLink, emailSent: sent };
});
