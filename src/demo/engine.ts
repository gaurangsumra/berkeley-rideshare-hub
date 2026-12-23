// A small in-memory stand-in for the parts of the Supabase query API this app
// uses. The demo runs the same screens as the live site against it, so there is
// one UI to maintain and nothing to keep online.
//
// It covers what the screens ask for, not all of PostgREST: a new kind of query
// may need a line here before it works in the demo.

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;
export type Tables = Record<string, Row[]>;

export interface Change {
  eventType: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  new: Row;
  old: Row;
}

interface Relation {
  table: string;
  column: string;
  ref: string;
  /** Deleting the parent deletes the child. */
  cascade?: boolean;
}

// Foreign keys, as declared in supabase/migrations/001_initial_schema.sql.
const RELATIONS: Relation[] = [
  { table: "events", column: "created_by", ref: "profiles" },
  { table: "ride_groups", column: "event_id", ref: "events", cascade: true },
  { table: "ride_groups", column: "created_by", ref: "profiles" },
  { table: "profiles", column: "invited_via_ride_id", ref: "ride_groups" },
  { table: "ride_members", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_members", column: "user_id", ref: "profiles" },
  { table: "event_access", column: "event_id", ref: "events", cascade: true },
  { table: "event_access", column: "user_id", ref: "profiles" },
  { table: "event_access", column: "granted_via_ride_id", ref: "ride_groups" },
  { table: "event_interests", column: "event_id", ref: "events", cascade: true },
  { table: "event_interests", column: "user_id", ref: "profiles" },
  { table: "event_comments", column: "event_id", ref: "events", cascade: true },
  { table: "event_comments", column: "user_id", ref: "profiles" },
  { table: "notifications", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_group_messages", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_group_messages", column: "user_id", ref: "profiles" },
  { table: "ride_message_reads", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_message_reads", column: "user_id", ref: "profiles" },
  { table: "meeting_votes", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "meeting_votes", column: "user_id", ref: "profiles" },
  { table: "uber_payments", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "uber_payments", column: "payer_user_id", ref: "profiles" },
  { table: "payment_confirmations", column: "uber_payment_id", ref: "uber_payments", cascade: true },
  { table: "payment_reminders", column: "uber_payment_id", ref: "uber_payments", cascade: true },
  { table: "ride_invites", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_attendance_surveys", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_attendance_responses", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "ride_attendance_responses", column: "survey_id", ref: "ride_attendance_surveys", cascade: true },
  { table: "ride_completions", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "user_ratings", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "user_roles", column: "user_id", ref: "profiles" },
  { table: "email_notification_logs", column: "ride_id", ref: "ride_groups", cascade: true },
  { table: "feedback_submissions", column: "ride_id", ref: "ride_groups" },
  { table: "calendar_tokens", column: "user_id", ref: "profiles" },
];

const DEFAULTS: Record<string, () => Row> = {
  profiles: () => ({ photo: null, program: null, venmo_username: null, is_invited_user: false, invited_via_ride_id: null }),
  events: () => ({ description: null }),
  ride_groups: () => ({ meeting_point: null, capacity: null, min_capacity: null }),
  ride_members: () => ({ role: null, status: null, willing_to_pay: null }),
  event_access: () => ({ granted_via_ride_id: null, granted_at: new Date().toISOString() }),
  notifications: () => ({ ride_id: null, metadata: null, read: false }),
  uber_payments: () => ({ amount: null, cost_type: null, venmo_link: null, payer_venmo_username: null }),
  payment_confirmations: () => ({ confirmed_at: new Date().toISOString() }),
  payment_reminders: () => ({ reminder_count: 0, last_reminder_sent: null, payment_confirmed: false }),
  ride_message_reads: () => ({ last_read_at: new Date().toISOString() }),
  ride_attendance_surveys: () => ({ survey_status: "pending", responses_received: 0, survey_sent_at: null, reminder_sent_at: null, consensus_processed: false }),
  ride_attendance_responses: () => ({ responded_at: new Date().toISOString() }),
  ride_completions: () => ({ completed_at: new Date().toISOString(), confirmed_by_consensus: false }),
  user_roles: () => ({ role: "user" }),
  feedback_submissions: () => ({ status: "open", admin_notes: null, ride_id: null }),
};

const PUBLIC_PROFILE_COLUMNS = ["id", "name", "photo", "program", "created_at"];

// ---------------------------------------------------------------- select=... --

interface Embed {
  key: string;
  target: string;
  hint?: string;
  inner: boolean;
  select: Selection;
}
interface Selection {
  all: boolean;
  columns: { key: string; column: string }[];
  embeds: Embed[];
}

const splitTopLevel = (text: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts.map((p) => p.trim()).filter(Boolean);
};

const parseSelection = (text: string): Selection => {
  const selection: Selection = { all: false, columns: [], embeds: [] };
  for (const part of splitTopLevel(text.replace(/\s+/g, ""))) {
    const embed = part.match(/^(?:([\w]+):)?([\w]+)((?:![\w]+)*)\((.*)\)$/);
    if (embed) {
      const [, alias, target, modifiers, inside] = embed;
      const hints = modifiers.split("!").filter(Boolean);
      selection.embeds.push({
        key: alias ?? target,
        target,
        inner: hints.includes("inner"),
        hint: hints.find((h) => h !== "inner" && h !== "left"),
        select: parseSelection(inside),
      });
    } else if (part === "*") {
      selection.all = true;
    } else {
      const [first, second] = part.split(":");
      selection.columns.push(second ? { key: first, column: second } : { key: first, column: first });
    }
  }
  return selection;
};

// ------------------------------------------------------------------- filters --

type Test = (value: any) => boolean;
interface Filter {
  path: string[];
  test: Test;
}

const ISO_DATE = /^\d{4}-\d\d-\d\dT/;
const compare = (a: any, b: any): number => {
  if (typeof a === "string" && typeof b === "string" && ISO_DATE.test(a) && ISO_DATE.test(b)) return Date.parse(a) - Date.parse(b);
  if (typeof a === "number" || typeof b === "number") return Number(a) - Number(b);
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
};
const same = (a: any, b: any) => (typeof a === "boolean" || typeof b === "boolean" ? String(a) === String(b) : compare(a, b) === 0);
const present = (test: Test): Test => (value) => value !== null && value !== undefined && test(value);
const likeToRegExp = (pattern: string, flags: string) =>
  new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, "[\\s\\S]*").replace(/_/g, "[\\s\\S]")}$`, flags);

const operators: Record<string, (argument: any) => Test> = {
  eq: (x) => present((v) => same(v, x)),
  neq: (x) => present((v) => !same(v, x)),
  gt: (x) => present((v) => compare(v, x) > 0),
  gte: (x) => present((v) => compare(v, x) >= 0),
  lt: (x) => present((v) => compare(v, x) < 0),
  lte: (x) => present((v) => compare(v, x) <= 0),
  in: (xs: any[]) => present((v) => xs.some((x) => same(v, x))),
  is: (x) => (v) => (x === null || x === "null" ? v === null || v === undefined : same(v ?? null, x)),
  like: (x) => present((v) => likeToRegExp(x, "").test(String(v))),
  ilike: (x) => present((v) => likeToRegExp(x, "i").test(String(v))),
};

// ------------------------------------------------------------------- results --

export interface QueryError {
  code: string;
  message: string;
  details: string | null;
  hint: string | null;
}
interface Result {
  data: any;
  error: QueryError | null;
  count: number | null;
  status: number;
  statusText: string;
}
const failure = (code: string, message: string, status = 400): Result => ({
  data: null, error: { code, message, details: null, hint: null }, count: null, status, statusText: "",
});

export class Database {
  private listeners = new Set<(change: Change) => void>();

  constructor(public tables: Tables) {}

  onChange(listener: (change: Change) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  from(table: string) {
    return new Query(this, table);
  }

  rows(table: string): Row[] {
    const base = this.tables[table === "public_profiles" ? "profiles" : table];
    if (!base) throw failure("PGRST205", `Could not find the table 'public.${table}' in the schema cache`, 404);
    return base;
  }

  insert(table: string, values: Row): Row {
    const row: Row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[table]?.() };
    for (const [key, value] of Object.entries(values)) if (value !== undefined) row[key] = value;
    this.rows(table).push(row);
    this.emit({ eventType: "INSERT", table, new: { ...row }, old: {} });
    if (table === "meeting_votes") this.syncMeetingPoint(row.ride_id);
    if (table === "ride_attendance_responses") this.countAttendance(row.survey_id);
    return row;
  }

  update(table: string, row: Row, values: Row) {
    const old = { ...row };
    for (const [key, value] of Object.entries(values)) if (value !== undefined) row[key] = value;
    this.emit({ eventType: "UPDATE", table, new: { ...row }, old });
  }

  remove(table: string, row: Row) {
    const rows = this.rows(table);
    const index = rows.indexOf(row);
    if (index < 0) return;
    rows.splice(index, 1);
    for (const relation of RELATIONS) {
      if (relation.ref !== table) continue;
      const children = this.rows(relation.table).filter((child) => child[relation.column] === row.id);
      for (const child of children) {
        if (relation.cascade) this.remove(relation.table, child);
        else child[relation.column] = null;
      }
    }
    this.emit({ eventType: "DELETE", table, new: {}, old: { ...row } });
    if (table === "meeting_votes") this.syncMeetingPoint(row.ride_id);
  }

  /** Same rule as the trg_sync_meeting_point trigger. */
  private syncMeetingPoint(rideId: string) {
    const ride = this.rows("ride_groups").find((r) => r.id === rideId);
    const tally = new Map<string, number>();
    for (const v of this.rows("meeting_votes")) if (v.ride_id === rideId) tally.set(v.vote_option, (tally.get(v.vote_option) ?? 0) + 1);
    if (!ride || tally.size === 0) return;
    const top = Math.max(...tally.values());
    const winner = [...tally].filter(([, n]) => n === top).map(([option]) => option).sort().join(" OR ");
    if (winner !== ride.meeting_point) this.update("ride_groups", ride, { meeting_point: winner });
  }

  /** Same rule as private.settle_attendance: a majority decides, and on a tie
   *  the person's own answer does. Runs once half the riders have answered. */
  private countAttendance(surveyId: string) {
    const survey = this.rows("ride_attendance_surveys").find((s) => s.id === surveyId);
    if (!survey) return;
    const answers = this.rows("ride_attendance_responses").filter((r) => r.survey_id === surveyId);
    const riders = this.rows("ride_members").filter((m) => m.ride_id === survey.ride_id && m.status === "joined");
    this.update("ride_attendance_surveys", survey, { responses_received: answers.length });
    if (survey.consensus_processed || answers.length * 2 < riders.length) return;

    for (const { user_id } of riders) {
      const votes = answers.filter((r) => r.attended_user_ids.includes(user_id));
      const tie = votes.length * 2 === answers.length && votes.some((r) => r.respondent_user_id === user_id);
      if (votes.length * 2 > answers.length || tie) {
        this.insert("ride_completions", {
          ride_id: survey.ride_id, user_id, confirmed_by_consensus: true, vote_count: votes.length, total_voters: answers.length,
        });
      }
    }
    this.update("ride_attendance_surveys", survey, { survey_status: "completed", consensus_processed: true });
  }

  private emit(change: Change) {
    for (const listener of [...this.listeners]) listener(change);
  }

  /** Finds how `target` relates to `table`: a row it points to, or rows pointing at it. */
  relate(table: string, target: string, hint?: string): { many: boolean; relation: Relation; table: string } {
    const base = target === "public_profiles" ? "profiles" : target;
    const constraint = (r: Relation) => `${r.table}_${r.column}_fkey`;
    const matches = (r: Relation) => !hint || hint === constraint(r) || hint === r.column;
    const byColumn = RELATIONS.find((r) => r.table === table && r.column === target);
    if (byColumn) return { many: false, relation: byColumn, table: byColumn.ref };
    const found = [
      ...RELATIONS.filter((r) => r.table === table && r.ref === base && matches(r)).map((relation) => ({ many: false, relation, table: target })),
      ...RELATIONS.filter((r) => r.table === base && r.ref === table && matches(r)).map((relation) => ({ many: true, relation, table: target })),
    ];
    if (found.length === 0) throw failure("PGRST200", `Could not find a relationship between '${table}' and '${target}' in the schema cache`);
    if (found.length > 1) throw failure("PGRST201", `Could not embed because more than one relationship was found for '${table}' and '${target}'`, 300);
    return found[0];
  }

  /** Applies filters and shapes one row. Returns null when an inner join drops it. */
  shape(table: string, row: Row, selection: Selection, filters: Filter[]): Row | null {
    for (const f of filters) if (f.path.length === 1 && !f.test(row[f.path[0]])) return null;

    const out: Row = {};
    if (selection.all) {
      if (table === "public_profiles") for (const c of PUBLIC_PROFILE_COLUMNS) out[c] = row[c];
      else Object.assign(out, row);
    }
    for (const { key, column } of selection.columns) out[key] = row[column] ?? null;

    for (const embed of selection.embeds) {
      const link = this.relate(table, embed.target, embed.hint);
      const inside = filters.filter((f) => f.path.length > 1 && f.path[0] === embed.key).map((f) => ({ ...f, path: f.path.slice(1) }));
      const candidates = link.many
        ? this.rows(link.table).filter((r) => r[link.relation.column] === row.id)
        : this.rows(link.table).filter((r) => r.id === row[link.relation.column]);
      const shaped = candidates.map((r) => this.shape(link.table, r, embed.select, inside)).filter((r): r is Row => r !== null);
      if (embed.inner && shaped.length === 0) return null;
      out[embed.key] = link.many ? shaped : shaped[0] ?? null;
    }
    return out;
  }
}

export class Query implements PromiseLike<Result> {
  private action: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selection: string | null = null;
  private values: any = null;
  private conflict = ["id"];
  private filters: Filter[] = [];
  private sorts: { column: string; ascending: boolean }[] = [];
  private max = Infinity;
  private mode: "many" | "single" | "maybe" = "many";
  private counting = false;
  private headOnly = false;

  constructor(private db: Database, private table: string) {}

  select(columns = "*", options: { count?: string; head?: boolean } = {}) {
    this.selection = columns;
    this.counting = !!options.count;
    this.headOnly = !!options.head;
    return this;
  }
  insert(values: Row | Row[]) {
    this.action = "insert";
    this.values = values;
    return this;
  }
  update(values: Row) {
    this.action = "update";
    this.values = values;
    return this;
  }
  upsert(values: Row | Row[], options: { onConflict?: string } = {}) {
    this.action = "upsert";
    this.values = values;
    if (options.onConflict) this.conflict = options.onConflict.split(",").map((c) => c.trim());
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }

  private where(column: string, operator: string, argument: any) {
    this.filters.push({ path: column.split("."), test: operators[operator](argument) });
    return this;
  }
  eq(column: string, value: any) { return this.where(column, "eq", value); }
  neq(column: string, value: any) { return this.where(column, "neq", value); }
  gt(column: string, value: any) { return this.where(column, "gt", value); }
  gte(column: string, value: any) { return this.where(column, "gte", value); }
  lt(column: string, value: any) { return this.where(column, "lt", value); }
  lte(column: string, value: any) { return this.where(column, "lte", value); }
  in(column: string, values: any[]) { return this.where(column, "in", values); }
  is(column: string, value: any) { return this.where(column, "is", value); }
  like(column: string, pattern: string) { return this.where(column, "like", pattern); }
  ilike(column: string, pattern: string) { return this.where(column, "ilike", pattern); }
  /** Top-level only: "a.eq.1,b.is.null" */
  or(expression: string) {
    const tests = splitTopLevel(expression).map((term) => {
      const [column, operator, ...rest] = term.split(".");
      return { column, test: operators[operator](rest.join(".")) };
    });
    this.anyOf.push((row) => tests.some(({ column, test }) => test(row[column])));
    return this;
  }
  private anyOf: ((row: Row) => boolean)[] = [];

  order(column: string, options: { ascending?: boolean } = {}) {
    this.sorts.push({ column, ascending: options.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }

  then<A = Result, B = never>(resolve?: ((value: Result) => A | PromiseLike<A>) | null, reject?: ((reason: any) => B | PromiseLike<B>) | null): Promise<A | B> {
    // A short pause keeps loading states visible, as they are on the live site.
    return new Promise<Result>((done) => setTimeout(() => done(this.run()), 60)).then(resolve, reject);
  }

  run(): Result {
    try {
      return this.execute();
    } catch (error) {
      if (error && typeof error === "object" && "error" in error) return error as Result;
      return failure("DEMO", error instanceof Error ? error.message : String(error), 500);
    }
  }

  private matching(selection: Selection): { row: Row; shaped: Row }[] {
    const found: { row: Row; shaped: Row }[] = [];
    for (const row of this.db.rows(this.table)) {
      if (!this.anyOf.every((test) => test(row))) continue;
      const shaped = this.db.shape(this.table, row, selection, this.filters);
      if (shaped) found.push({ row, shaped });
    }
    return found;
  }

  private execute(): Result {
    const selection = parseSelection(this.selection ?? "*");
    let found: { row: Row; shaped: Row }[];

    if (this.action === "insert" || this.action === "upsert") {
      const rows = (Array.isArray(this.values) ? this.values : [this.values]).map((values: Row) => {
        const existing = this.action === "upsert"
          ? this.db.rows(this.table).find((r) => this.conflict.every((c) => values[c] !== undefined && r[c] === values[c]))
          : undefined;
        if (!existing) return this.db.insert(this.table, values);
        this.db.update(this.table, existing, values);
        return existing;
      });
      found = rows.map((row) => ({ row, shaped: this.db.shape(this.table, row, selection, [])! }));
    } else {
      found = this.matching(selection);
      if (this.action === "update") {
        found.forEach(({ row }) => this.db.update(this.table, row, this.values));
        found = found.map(({ row }) => ({ row, shaped: this.db.shape(this.table, row, selection, [])! }));
      }
      if (this.action === "delete") found.forEach(({ row }) => this.db.remove(this.table, row));
    }

    if (this.action !== "select" && this.selection === null) {
      return { data: null, error: null, count: null, status: this.action === "insert" ? 201 : 204, statusText: "" };
    }

    const count = this.counting ? found.length : null;
    if (this.headOnly) return { data: null, error: null, count, status: 200, statusText: "OK" };

    if (this.sorts.length) {
      found.sort((a, b) => {
        for (const { column, ascending } of this.sorts) {
          const [x, y] = [a.row[column], b.row[column]];
          // Postgres: nulls sort as larger than everything else.
          const order = x == null || y == null ? Number(x == null) - Number(y == null) : compare(x, y);
          if (order) return ascending ? order : -order;
        }
        return 0;
      });
    }
    // Hand out copies: screens must not be able to edit the store by accident.
    const data = structuredClone(found.slice(0, this.max).map((f) => f.shaped));

    if (this.mode !== "many") {
      if (data.length > 1 || (data.length === 0 && this.mode === "single")) {
        return failure("PGRST116", "Cannot coerce the result to a single JSON object", 406);
      }
      return { data: data[0] ?? null, error: null, count, status: 200, statusText: "OK" };
    }
    return { data, error: null, count, status: 200, statusText: "OK" };
  }
}
