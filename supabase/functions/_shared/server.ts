import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2.76.1';
import { corsHeaders, isAllowedOrigin } from './cors.ts';

/** An answer the user should read, as opposed to a fault on our side. */
export class Refusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Handler = (req: Request, db: SupabaseClient, caller: User) => Promise<Record<string, unknown>>;

/** Runs `handler` for signed-in users. `db` ignores row-level security, so the
 *  handler has to check what the caller may do before it reads or writes. */
export function serveUsers(handler: Handler) {
  Deno.serve(async (req) => {
    const origin = req.headers.get('origin');
    const headers = { ...corsHeaders(origin), 'Content-Type': 'application/json' };
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

    if (req.method === 'OPTIONS') return new Response(null, { headers });
    if (!isAllowedOrigin(origin)) return reply({ error: 'Origin not allowed' }, 403);

    try {
      const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const jwt = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
      const { data } = await db.auth.getUser(jwt);
      if (!data.user) throw new Refusal('Please sign in again', 401);
      return reply(await handler(req, db, data.user));
    } catch (error) {
      if (error instanceof Refusal) return reply({ error: error.message }, error.status);
      console.error(error);
      return reply({ error: 'Something went wrong on our side. Try again in a minute.' }, 500);
    }
  });
}

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

/** Berkeley time, whatever clock the server runs on. */
export const berkeleyTime = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
