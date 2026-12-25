import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

type Client = SupabaseClient<Database>;

let active: Client | null = null;

const createLiveClient = (): Client => {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error(
      'Missing required Supabase environment variables. ' +
      'Please copy .env.example to .env and fill in your values.'
    );
  }
  return createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      storage: localStorage,
      persistSession: true,
      autoRefreshToken: true,
    }
  });
};

/** main.tsx calls this in demo mode, so no live client is ever created there. */
export const setBackend = (client: Client) => {
  active = client;
};

// Every screen imports this one object. It forwards to whichever backend the
// tab is running against: the live project, or the in-browser demo.
export const supabase = new Proxy({} as Client, {
  get(_target, property) {
    active ??= createLiveClient();
    const value = Reflect.get(active, property, active);
    return typeof value === 'function' ? value.bind(active) : value;
  },
});

/** True when the live backend answers quickly. The free plan can put the
 *  project to sleep, and a sleeping project has no DNS entry at all. */
export const isBackendReachable = async (timeoutMs = 6000): Promise<boolean> => {
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return response.ok;
  } catch {
    return false;
  }
};
