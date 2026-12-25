import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database as Schema } from "@/integrations/supabase/types";
import { Database, type Change, type Row, type Tables } from "./engine";
import { DEMO_STORE_KEY, exitDemo } from "./mode";
import { buildSeed, VISITOR_ID, VISITOR_NAME } from "./seed";
import { startCompanions } from "./companions";
import { sampleInsights } from "./insights";

// The object the app sees as `supabase` in demo mode. Everything lives in this
// tab: no request ever leaves the browser.

const loadTables = (): Tables => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DEMO_STORE_KEY) ?? "null");
    // Dates are relative to the day the store was created, so start over daily.
    if (saved?.day === new Date().toDateString()) return saved.tables;
  } catch {
    // unreadable or blocked storage: fall through to fresh data
  }
  return buildSeed();
};

export const db = new Database(loadTables());

let saving: number | undefined;
db.onChange(() => {
  window.clearTimeout(saving);
  saving = window.setTimeout(() => {
    try {
      sessionStorage.setItem(DEMO_STORE_KEY, JSON.stringify({ day: new Date().toDateString(), tables: db.tables }));
    } catch {
      // no storage: the demo still works, it just resets on refresh
    }
  }, 250);
});

const visitor = () => db.rows("profiles").find((p) => p.id === VISITOR_ID)!;

// ---------------------------------------------------------------------- auth --

const session = () => {
  const user = {
    id: VISITOR_ID, email: visitor().email, aud: "authenticated", role: "authenticated",
    app_metadata: {}, user_metadata: { name: VISITOR_NAME }, created_at: visitor().created_at,
  };
  return { access_token: "demo", refresh_token: "demo", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
};
const unavailable = (what: string) => ({ message: `${what} is switched off in the demo.`, name: "DemoError", status: 400 });

const auth = {
  getSession: async () => ({ data: { session: session() }, error: null }),
  getUser: async () => ({ data: { user: session().user }, error: null }),
  onAuthStateChange: (callback: (event: string, value: unknown) => void) => {
    const timer = window.setTimeout(() => callback("INITIAL_SESSION", session()), 0);
    return { data: { subscription: { id: "demo", callback, unsubscribe: () => window.clearTimeout(timer) } } };
  },
  signOut: async () => {
    exitDemo();
    return { error: null };
  },
  signInWithOAuth: async () => ({ data: { provider: "google", url: null }, error: unavailable("Google sign-in") }),
  signInWithPassword: async () => ({ data: { user: null, session: null }, error: unavailable("Sign-in") }),
  signUp: async () => ({ data: { user: null, session: null }, error: unavailable("Sign-up") }),
  resetPasswordForEmail: async () => ({ data: null, error: unavailable("Password reset") }),
  updateUser: async () => ({ data: { user: null }, error: unavailable("Changing your password") }),
  setSession: async () => ({ data: { session: session(), user: session().user }, error: null }),
};

// ------------------------------------------------------- database functions --

const rpc: Record<string, (args: Row) => unknown> = {
  has_role: ({ _user_id, _role }) => db.rows("user_roles").some((r) => r.user_id === _user_id && r.role === _role),
  // Same rule as the get_user_ride_stats function in the database.
  get_user_ride_stats: ({ user_uuid }) => {
    const joined = db.rows("ride_members").filter((m) => m.user_id === user_uuid && m.status === "joined").map((m) => m.ride_id);
    const completions = db.rows("ride_completions");
    const checked = joined.filter((id) => completions.some((c) => c.ride_id === id)
      || db.rows("ride_attendance_surveys").some((s) => s.ride_id === id && s.consensus_processed));
    const came = checked.filter((id) => completions.some((c) => c.ride_id === id && c.user_id === user_uuid && c.confirmed_by_consensus));
    return [{
      total_rides: joined.length,
      completed_rides: came.length,
      completion_percentage: checked.length === 0 ? 0 : Math.round((came.length / checked.length) * 1000) / 10,
    }];
  },
  search_events: ({ search_query }) => {
    const words = String(search_query).toLowerCase().split(/\s+/).filter(Boolean);
    return db.rows("events").filter((e) => words.every((w) => `${e.name} ${e.destination} ${e.city}`.toLowerCase().includes(w)));
  },
  get_invite_preview: () => ({ valid: false, reason: "invalid" }),
  redeem_ride_invite: () => ({ success: false, reason: "invalid" }),
};

// ---------------------------------------------------------- server functions --

const functions = {
  invoke: async (name: string, options: { body?: Row } = {}) => {
    await new Promise((resolve) => setTimeout(resolve, name === "growth-insights" ? 1400 : 150));
    switch (name) {
      case "send-ride-notification":
        return { data: { success: true, sent: 0, failed: 0, skipped: "demo" }, error: null };
      case "send-ride-invite":
        return { data: { success: true, demo: true, emailSent: false, inviteLink: `${window.location.origin}/demo` }, error: null };
      case "growth-insights":
        return { data: sampleInsights(db), error: null };
      default:
        return { data: null, error: unavailable(name) };
    }
  },
};

// ------------------------------------------------------------------ realtime --

const channel = (name: string) => {
  const stops: (() => void)[] = [];
  const self = {
    topic: name,
    on(_type: string, spec: { event: string; table: string; filter?: string }, callback: (payload: unknown) => void) {
      const [, column, value] = spec.filter?.match(/^(\w+)=eq\.(.+)$/) ?? [];
      stops.push(db.onChange((change: Change) => {
        if (change.table !== spec.table || (spec.event !== "*" && spec.event !== change.eventType)) return;
        const row = change.eventType === "DELETE" ? change.old : change.new;
        if (column && String(row[column]) !== value) return;
        setTimeout(() => callback({ ...change, schema: "public" }), 0);
      }));
      return self;
    },
    subscribe(callback?: (status: string) => void) {
      callback?.("SUBSCRIBED");
      return self;
    },
    unsubscribe: async () => {
      stops.splice(0).forEach((stop) => stop());
      return "ok";
    },
  };
  return self;
};

// ------------------------------------------------------------------- storage --

const files = new Map<string, string>();
const storage = {
  from: () => ({
    upload: async (path: string, file: Blob) => {
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      files.set(path, url);
      return { data: { path }, error: null };
    },
    getPublicUrl: (path: string) => ({ data: { publicUrl: files.get(path) ?? "" } }),
    remove: async (paths: string[]) => {
      paths.forEach((path) => files.delete(path));
      return { data: [], error: null };
    },
  }),
};

startCompanions(db);

export const demoClient = {
  auth,
  storage,
  functions,
  from: (table: string) => db.from(table),
  rpc: async (name: string, args: Row = {}) =>
    rpc[name] ? { data: structuredClone(rpc[name](args)), error: null } : { data: null, error: unavailable(name) },
  channel,
  removeChannel: (target: { unsubscribe: () => Promise<string> }) => target.unsubscribe(),
} as unknown as SupabaseClient<Schema>;
