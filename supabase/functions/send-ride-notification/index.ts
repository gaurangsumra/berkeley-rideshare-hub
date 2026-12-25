import { siteFor } from '../_shared/cors.ts';
import { sendEmail, type Email } from '../_shared/email.ts';
import { berkeleyTime, isUuid, Refusal, serveUsers } from '../_shared/server.ts';

// POST { rideId, type, messageId? }
//
// Tells the other people in a ride that something happened. The caller only says
// what happened: who is told, and in what words, is decided here from the
// database. Recipients or text sent by the browser are ignored.

const HOUR = 60 * 60 * 1000;
const MAX_PER_RIDE_AND_HOUR = 20;
const CHAT_QUIET_PERIOD = 10 * 60 * 1000;

interface RideRow {
  departure_time: string;
  meeting_point: string | null;
  capacity: number | null;
  events: { name: string } | null;
  ride_members: { user_id: string; status: string; profiles: { name: string; email: string } | null }[];
}

interface Context {
  who: string;
  event: string;
  leaves: string;
  meetingPoint: string | null;
  seats: number | null;
  message?: string;
  fare?: { total: string; share: string };
}

const TEMPLATES: Record<string, (c: Context) => Pick<Email, 'subject' | 'lines'>> = {
  member_joined: ({ who, event, leaves }) => ({
    subject: `${who} joined your ride to ${event}`,
    lines: [`You leave ${leaves}.`],
  }),
  member_left: ({ who, event, leaves }) => ({
    subject: `${who} left your ride to ${event}`,
    lines: [`The ride still leaves ${leaves}. There is a seat free now.`],
  }),
  ride_deleted: ({ event, leaves }) => ({
    subject: `Your ride to ${event} was cancelled`,
    lines: [`It was due to leave ${leaves}. Look for another ride, or offer one yourself.`],
  }),
  ride_updated: ({ who, event, leaves, meetingPoint, seats }) => ({
    subject: `${who} changed your ride to ${event}`,
    lines: [`It now leaves ${leaves}.`, ...(meetingPoint ? [`Meet at ${meetingPoint}.`] : []), ...(seats ? [`It has ${seats} seats.`] : [])],
  }),
  meeting_point_changed: ({ event, leaves, meetingPoint }) => ({
    subject: `New meeting point for your ride to ${event}`,
    lines: [`Meet at ${meetingPoint ?? 'the spot your group agrees on in the chat'}.`, `You leave ${leaves}.`],
  }),
  payment_request: ({ who, event, fare }) => ({
    subject: `Your share of the ride to ${event}`,
    lines: fare ? [`${who} paid ${fare.total}.`, `Your share is ${fare.share}. You'll find it under My Rides.`] : [`${who} paid for the ride. You'll find your share under My Rides.`],
  }),
  new_chat_message: ({ who, event, message }) => ({
    subject: `${who} wrote to your ride to ${event}`,
    lines: message ? [message] : [],
  }),
};

serveUsers(async (req, db, caller) => {
  const { type, rideId, messageId } = await req.json().catch(() => ({}));
  if (!Object.hasOwn(TEMPLATES, type) || !isUuid(rideId)) throw new Refusal('Unknown notification');

  const { data: ride, error } = await db
    .from('ride_groups')
    .select('departure_time, meeting_point, capacity, events(name), ride_members(user_id, status, profiles:user_id(name, email))')
    .eq('id', rideId)
    .maybeSingle<RideRow>();
  if (error) throw error;

  const riders = ride?.ride_members ?? [];
  const me = riders.find((r) => r.user_id === caller.id);
  if (!ride || !me) throw new Refusal('Only people in this ride can do that', 403);

  const others = riders.filter((r) => r.user_id !== caller.id && r.status === 'joined');
  if (others.length === 0) return { success: true, sent: 0, failed: 0 };

  const context: Context = {
    who: me.profiles?.name ?? 'Someone',
    event: ride.events?.name ?? 'your event',
    leaves: berkeleyTime(ride.departure_time),
    meetingPoint: ride.meeting_point,
    seats: ride.capacity,
  };

  if (type === 'new_chat_message') {
    if (!isUuid(messageId)) throw new Refusal('Unknown message');
    const { data: row } = await db
      .from('ride_group_messages').select('message').eq('id', messageId).eq('ride_id', rideId).eq('user_id', caller.id).maybeSingle();
    if (!row) throw new Refusal('Unknown message');
    context.message = row.message.length > 140 ? `${row.message.slice(0, 140)}...` : row.message;

    // One unread chat notice per ride is enough, however long the conversation.
    const { data: unread } = await db
      .from('notifications').select('user_id').eq('ride_id', rideId).eq('type', 'new_message').eq('read', false);
    const waiting = new Set(unread?.map((n) => n.user_id));
    const fresh = others.filter((r) => !waiting.has(r.user_id));
    if (fresh.length > 0) {
      const { error: noticeError } = await db.from('notifications').insert(fresh.map((r) => ({
        user_id: r.user_id, ride_id: rideId, type: 'new_message', title: 'New message', message: `${context.who}: ${context.message}`,
      })));
      if (noticeError) console.error(noticeError);
    }
  }

  if (type === 'payment_request') {
    const { data: payment } = await db
      .from('uber_payments').select('amount').eq('ride_id', rideId).eq('payer_user_id', caller.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!payment) throw new Refusal('Unknown payment');
    const people = riders.filter((r) => r.status === 'joined').length;
    context.fare = { total: `$${Number(payment.amount).toFixed(2)}`, share: `$${(Number(payment.amount) / people).toFixed(2)}` };
  }

  // Nobody wants an email per chat line, and nobody may use this to flood a group.
  const { data: recent } = await db
    .from('email_notification_logs').select('notification_type, sent_at').eq('ride_id', rideId).gte('sent_at', new Date(Date.now() - HOUR).toISOString());
  const chattedJustNow = recent?.some((l) => l.notification_type === 'new_chat_message' && Date.now() - Date.parse(l.sent_at) < CHAT_QUIET_PERIOD);
  if ((recent?.length ?? 0) >= MAX_PER_RIDE_AND_HOUR || (type === 'new_chat_message' && chattedJustNow)) {
    return { success: true, sent: 0, failed: 0, skipped: 'recently emailed' };
  }

  const addresses = others.map((r) => r.profiles?.email).filter((a): a is string => !!a);
  const path = type === 'ride_deleted' ? '/events' : type === 'payment_request' ? '/my-rides' : `/rides/${rideId}${type === 'new_chat_message' ? '?openChat=true' : ''}`;
  const result = await sendEmail(addresses, {
    ...TEMPLATES[type](context),
    button: { label: type === 'ride_deleted' ? 'See other rides' : type === 'new_chat_message' ? 'Reply in the chat' : 'Open Berkeley Rides', url: siteFor(req) + path },
  });
  if (result.skipped) return { success: true, sent: 0, failed: 0, skipped: 'email is not set up' };

  const { error: logError } = await db.from('email_notification_logs').insert({
    ride_id: rideId,
    message_id: type === 'new_chat_message' ? messageId : null,
    recipient_emails: addresses,
    notification_type: type,
    success: result.sent,
    failed_recipients: result.sent ? null : addresses,
    error_message: result.error ?? null,
  });
  if (logError) console.error(logError);
  return { success: true, sent: result.sent ? addresses.length : 0, failed: result.sent ? 0 : addresses.length };
});
