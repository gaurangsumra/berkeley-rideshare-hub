import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';
import { corsHeaders as buildCors, isAllowedOrigin } from '../_shared/cors.ts';

const SYSTEM_PROMPT = `You are a growth product manager analyzing funnel metrics for Berkeley Rideshare Hub, a ride-sharing coordination app for UC Berkeley Haas students. Users discover events, form ride groups to get there, chat to coordinate, complete rides, and split Uber costs via Venmo.

You will receive a JSON snapshot of the product's full-funnel metrics. Analyze it like a growth PM preparing for a weekly growth review:
- Identify the biggest drop-off points in the funnel and quantify them.
- Distinguish activation, engagement, retention, monetization, and referral/virality problems.
- For each insight, propose one concrete, scoped experiment the team could ship within a week, with a clear success metric.
- Be specific to the numbers given — cite actual figures and conversion rates. Never invent data that isn't in the snapshot.
- Small absolute numbers are expected (this is a campus product); reason about rates and cohort behavior, not scale.
- Rank insights by expected impact on weekly active ridership.`;

// Structured-output schema: every object must set additionalProperties: false
const INSIGHTS_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Two or three sentence executive summary of overall funnel health',
    },
    funnel_health: { type: 'string', enum: ['strong', 'moderate', 'at_risk'] },
    insights: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short headline for the insight' },
          category: {
            type: 'string',
            enum: ['activation', 'engagement', 'retention', 'monetization', 'virality'],
          },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          finding: {
            type: 'string',
            description: 'What the data shows, citing specific numbers from the snapshot',
          },
          experiment: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              description: { type: 'string', description: 'What to build/change, scoped to ~1 week' },
              success_metric: { type: 'string' },
              effort: { type: 'string', enum: ['low', 'medium', 'high'] },
            },
            required: ['name', 'description', 'success_metric', 'effort'],
            additionalProperties: false,
          },
          expected_impact: { type: 'string' },
        },
        required: ['title', 'category', 'severity', 'finding', 'experiment', 'expected_impact'],
        additionalProperties: false,
      },
    },
  },
  required: ['summary', 'funnel_health', 'insights'],
  additionalProperties: false,
};

interface GrowthMetrics {
  generated_at: string;
  funnel: Record<string, number>;
  activation: Record<string, number>;
  engagement: Record<string, number>;
  retention: Record<string, number>;
  monetization: Record<string, number>;
  virality: Record<string, number>;
  supply: Record<string, number>;
}

async function gatherMetrics(supabase: ReturnType<typeof createClient>): Promise<GrowthMetrics> {
  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString();

  const [
    { data: profiles },
    { data: members },
    { data: rides },
    { data: completions },
    { data: messages },
    { data: payments },
    { data: confirmations },
    { data: ratings },
    { data: interests },
    { count: totalEvents },
    { count: upcomingEvents },
  ] = await Promise.all([
    supabase.from('profiles').select('id, created_at, is_invited_user'),
    supabase.from('ride_members').select('user_id, ride_id, created_at, status'),
    supabase.from('ride_groups').select('id, departure_time, created_at'),
    supabase.from('ride_completions').select('ride_id'),
    supabase.from('ride_group_messages').select('user_id, created_at'),
    supabase.from('uber_payments').select('id, payer_user_id, amount, created_at'),
    supabase.from('payment_confirmations').select('user_id, uber_payment_id'),
    supabase.from('user_ratings').select('rating'),
    supabase.from('event_interests').select('user_id'),
    supabase.from('events').select('*', { count: 'exact', head: true }),
    supabase.from('events').select('*', { count: 'exact', head: true }).gte('date_time', now.toISOString()),
  ]);

  const allProfiles = profiles ?? [];
  const joinedMembers = (members ?? []).filter((m) => m.status === 'joined');

  // Funnel stages (distinct users)
  const interestedUsers = new Set((interests ?? []).map((i) => i.user_id));
  const riderUsers = new Set(joinedMembers.map((m) => m.user_id));
  const completedRideIds = new Set((completions ?? []).map((c) => c.ride_id));
  const completedUsers = new Set(joinedMembers.filter((m) => completedRideIds.has(m.ride_id)).map((m) => m.user_id));
  const payingUsers = new Set([
    ...(payments ?? []).map((p) => p.payer_user_id),
    ...(confirmations ?? []).map((c) => c.user_id),
  ]);

  // Activation: joined first ride within 7 days of signup
  const firstJoinByUser = new Map<string, string>();
  for (const m of joinedMembers) {
    if (!m.created_at) continue;
    const prev = firstJoinByUser.get(m.user_id);
    if (!prev || m.created_at < prev) firstJoinByUser.set(m.user_id, m.created_at);
  }
  let activatedIn7d = 0;
  for (const p of allProfiles) {
    const firstJoin = firstJoinByUser.get(p.id);
    if (p.created_at && firstJoin) {
      const days = (new Date(firstJoin).getTime() - new Date(p.created_at).getTime()) / (24 * 3600 * 1000);
      if (days <= 7) activatedIn7d++;
    }
  }

  // Engagement: weekly/monthly active (ride join or message)
  const active = (since: string) => {
    const ids = new Set<string>();
    joinedMembers.filter((m) => m.created_at && m.created_at >= since).forEach((m) => ids.add(m.user_id));
    (messages ?? []).filter((m) => m.created_at && m.created_at >= since).forEach((m) => ids.add(m.user_id));
    return ids.size;
  };

  // Retention: users with rides in 2+ distinct weeks; repeat riders
  const ridesPerUser = new Map<string, number>();
  joinedMembers.forEach((m) => ridesPerUser.set(m.user_id, (ridesPerUser.get(m.user_id) ?? 0) + 1));
  const repeatRiders = [...ridesPerUser.values()].filter((n) => n >= 2).length;

  // Supply: ride fill and completion
  const membersPerRide = new Map<string, number>();
  joinedMembers.forEach((m) => membersPerRide.set(m.ride_id, (membersPerRide.get(m.ride_id) ?? 0) + 1));
  const fills = [...membersPerRide.values()];
  const avgRideSize = fills.length ? fills.reduce((a, b) => a + b, 0) / fills.length : 0;
  const pastRides = (rides ?? []).filter((r) => r.departure_time && r.departure_time < now.toISOString());

  const confirmedPaymentIds = new Set((confirmations ?? []).map((c) => c.uber_payment_id));
  const ratingVals = (ratings ?? []).map((r) => r.rating).filter((r): r is number => r != null);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

  return {
    generated_at: now.toISOString(),
    funnel: {
      signed_up: allProfiles.length,
      expressed_event_interest: interestedUsers.size,
      joined_a_ride: riderUsers.size,
      completed_a_ride: completedUsers.size,
      participated_in_payment: payingUsers.size,
    },
    activation: {
      pct_signups_joining_ride_within_7_days: pct(activatedIn7d, allProfiles.length),
      pct_signups_ever_joining_ride: pct(riderUsers.size, allProfiles.length),
    },
    engagement: {
      weekly_active_users: active(sevenDaysAgo),
      monthly_active_users: active(thirtyDaysAgo),
      total_chat_messages: (messages ?? []).length,
      avg_rating: ratingVals.length ? Math.round((ratingVals.reduce((a, b) => a + b, 0) / ratingVals.length) * 10) / 10 : 0,
      total_ratings_given: ratingVals.length,
    },
    retention: {
      repeat_riders: repeatRiders,
      pct_riders_taking_second_ride: pct(repeatRiders, riderUsers.size),
    },
    monetization: {
      total_payments_logged: (payments ?? []).length,
      total_payment_volume_usd: Math.round((payments ?? []).reduce((s, p) => s + (p.amount ?? 0), 0)),
      pct_payments_confirmed: pct(confirmedPaymentIds.size, (payments ?? []).length),
    },
    virality: {
      invited_users: allProfiles.filter((p) => p.is_invited_user).length,
      organic_users: allProfiles.filter((p) => !p.is_invited_user).length,
      pct_users_from_invites: pct(allProfiles.filter((p) => p.is_invited_user).length, allProfiles.length),
    },
    supply: {
      total_events: totalEvents ?? 0,
      upcoming_events: upcomingEvents ?? 0,
      total_ride_groups: (rides ?? []).length,
      avg_members_per_ride: Math.round(avgRideSize * 10) / 10,
      pct_past_rides_completed: pct(completedRideIds.size, pastRides.length),
    },
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const corsHeaders = buildCors(origin);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  if (!isAllowedOrigin(origin)) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    // Admin-only: verify the caller's JWT and role server-side
    const authHeader = req.headers.get('Authorization') ?? '';
    const jwt = authHeader.replace('Bearer ', '');
    const { data: { user }, error: authError } = await supabase.auth.getUser(jwt);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: isAdmin } = await supabase.rpc('has_role', { _user_id: user.id, _role: 'admin' });
    if (isAdmin !== true) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const metrics = await gatherMetrics(supabase);

    const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY')! });
    const response = await anthropic.messages.create({
      model: 'claude-opus-4-8',
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: `Here is the current growth metrics snapshot:\n\n${JSON.stringify(metrics, null, 2)}`,
        },
      ],
      output_config: { format: { type: 'json_schema', schema: INSIGHTS_SCHEMA } },
    });

    const textBlock = response.content.find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      throw new Error(`No text output from model (stop_reason: ${response.stop_reason})`);
    }
    const insights = JSON.parse(textBlock.text);

    return new Response(JSON.stringify({ metrics, insights }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error in growth-insights:', error);
    const message = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
