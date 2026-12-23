import type { Row, Tables } from "./engine";

// Made-up data for the public demo. Nobody here exists. Every date is relative
// to "now", so the demo never goes stale, and the generator is seeded, so two
// visitors on the same day see the same thing.

const DAY = 24 * 60 * 60 * 1000;
const RIDESHARE = "Rideshare (Uber/Lyft)";
const CARPOOL = "Carpool (Student Driver)";

export const VISITOR_NAME = "Sam Carter";

type Person = [name: string, program: string];

const PEOPLE: Person[] = [
  [VISITOR_NAME, "Full-time MBA"],
  ["Jordan Blake", "Full-time MBA"],
  ["Mei Tanaka", "Full-time MBA"],
  ["Priya Raman", "Full-time MBA"],
  ["Diego Fuentes", "Full-time MBA"],
  ["Hannah Weiss", "Evening & Weekend MBA"],
  ["Omar Siddiqui", "Master of Financial Engineering"],
  ["Chloe Martin", "Full-time MBA"],
  ["Tunde Adeyemi", "Full-time MBA"],
  ["Lena Fischer", "MEng"],
  ["Kevin Park", "Full-time MBA"],
  ["Sofia Rossi", "Full-time MBA"],
  ["Arjun Nair", "Full-time MBA"],
  ["Grace Kim", "Undergraduate Business"],
  ["Mateo Silva", "Full-time MBA"],
  ["Nora Lindqvist", "Full-time MBA"],
  ["Isaac Cohen", "Evening & Weekend MBA"],
  ["Amara Okafor", "Full-time MBA"],
  ["Ben Whitaker", "Full-time MBA"],
  ["Yuki Sato", "MEng"],
  ["Camila Torres", "Full-time MBA"],
  ["Rahul Menon", "Master of Financial Engineering"],
  ["Zoe Bennett", "Undergraduate Business"],
  ["Fatima Noor", "Full-time MBA"],
  ["Liam Doyle", "Full-time MBA"],
  ["Anika Shah", "Full-time MBA"],
  ["Marcus Reid", "Evening & Weekend MBA"],
  ["Elena Petrova", "Full-time MBA"],
  ["Daniel Osei", "Full-time MBA"],
  ["Ruth Abrams", "Executive MBA"],
  ["Vikram Iyer", "Full-time MBA"],
  ["Paula Mendes", "Full-time MBA"],
  ["Jonas Berg", "MEng"],
  ["Aisha Rahman", "Full-time MBA"],
  ["Theo Laurent", "Full-time MBA"],
  ["Wen Li", "Master of Financial Engineering"],
  ["Carlos Vega", "Full-time MBA"],
  ["Megan O'Neil", "Full-time MBA"],
  ["Samir Haddad", "Evening & Weekend MBA"],
  ["Julia Novak", "Undergraduate Business"],
  ["Kwame Mensah", "Full-time MBA"],
  ["Ines Duarte", "Full-time MBA"],
  ["Ravi Kapoor", "Full-time MBA"],
  ["Hana Suzuki", "Full-time MBA"],
  ["Oliver Grant", "Executive MBA"],
  ["Leila Farah", "Full-time MBA"],
  ["Pedro Alves", "Full-time MBA"],
  ["Sara Holm", "MEng"],
  ["Noah Feldman", "Full-time MBA"],
  ["Divya Pillai", "Full-time MBA"],
  ["Adam Kowalski", "Full-time MBA"],
  ["Maya Benali", "Undergraduate Business"],
  ["Tom Whitfield", "Evening & Weekend MBA"],
  ["Rosa Jimenez", "Full-time MBA"],
  ["Emeka Obi", "Full-time MBA"],
  ["Clara Jensen", "Full-time MBA"],
  ["Nikhil Rao", "Full-time MBA"],
  ["Alice Moreau", "Guest"],
  ["Peter Lang", "Guest"],
  ["Joy Akande", "Guest"],
];

const hex = (n: number, width: number) => n.toString(16).padStart(width, "0");
/** Stable, valid-looking UUIDs: the prefix says what kind of row it is. */
const uid = (kind: number, n: number) => `${hex(kind, 8)}-0000-4000-8000-${hex(n, 12)}`;

export const personId = (name: string) => uid(0xa, PEOPLE.findIndex(([n]) => n === name) + 1);
export const VISITOR_ID = personId(VISITOR_NAME);

export const avatar = (name: string): string => {
  const initials = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  let hue = 0;
  for (const ch of name) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="hsl(${hue} 42% 40%)"/>` +
    `<text x="40" y="51" font-family="system-ui,sans-serif" font-size="30" font-weight="600" text-anchor="middle" fill="#fff">${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};

// Small seeded generator (mulberry32): same day, same demo.
const generator = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function buildSeed(now = new Date()): Tables {
  const random = generator(20260822);
  const pick = <T,>(items: T[]): T => items[Math.floor(random() * items.length)];
  const sample = <T,>(items: T[], n: number): T[] => {
    const pool = [...items];
    const out: T[] = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    return out;
  };

  const iso = (d: Date | number) => new Date(d).toISOString();
  const ago = (days: number, hours = 0) => iso(now.getTime() - days * DAY - hours * 60 * 60 * 1000);
  /** First given weekday at least `minDays` ahead, at a local time. */
  const next = (weekday: number, minDays: number, hour: number, minute = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + minDays);
    while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
    d.setHours(hour, minute, 0, 0);
    return d;
  };
  /** Local time on a day before today. */
  const past = (days: number, hour: number, minute = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hour, minute, 0, 0);
    return d;
  };
  const sameDay = (d: Date, hour: number, minute = 0) => {
    const copy = new Date(d);
    copy.setHours(hour, minute, 0, 0);
    return copy;
  };

  const t: Tables = {
    profiles: [], events: [], ride_groups: [], ride_members: [], event_access: [], event_interests: [],
    event_comments: [], notifications: [], ride_group_messages: [], ride_message_reads: [], meeting_votes: [],
    uber_payments: [], payment_confirmations: [], payment_reminders: [], ride_invites: [],
    ride_attendance_surveys: [], ride_attendance_responses: [], ride_completions: [], user_ratings: [],
    user_roles: [], email_notification_logs: [], feedback_submissions: [], calendar_tokens: [], demo_progress: [],
  };

  const counters: Record<number, number> = {};
  const id = (kind: number) => uid(kind, (counters[kind] = (counters[kind] ?? 0) + 1));

  // --- people ---------------------------------------------------------------
  PEOPLE.forEach(([name, program], i) => {
    const guest = program === "Guest";
    const [first, ...rest] = name.toLowerCase().replace(/[^a-z ]/g, "").split(" ");
    // Sign-ups build up over the last twelve weeks, faster at the start of term.
    const weeksAgo = 11.6 * Math.pow(1 - i / PEOPLE.length, 0.8);
    t.profiles.push({
      id: uid(0xa, i + 1),
      name,
      email: guest ? `${first}.${rest.join("")}@guest.example` : `${first}.${rest.join("")}@demo.example`,
      photo: avatar(name),
      program: guest ? "Invited guest" : program,
      venmo_username: random() < 0.8 ? `${first}-${rest.join("")}-demo` : null,
      is_invited_user: guest,
      invited_via_ride_id: null,
      created_at: ago(weeksAgo * 7, i % 20),
    });
  });
  t.user_roles.push({ id: id(0xb), user_id: VISITOR_ID, role: "admin", created_at: ago(80) });

  // --- builders -------------------------------------------------------------
  const addEvent = (name: string, destination: string, city: string, when: Date, description: string, by: string, created: string) => {
    const row: Row = { id: id(0xe), name, destination, city, date_time: iso(when), description, created_by: personId(by), created_at: created };
    t.events.push(row);
    return row;
  };
  const addRide = (event: Row, departs: Date, mode: string, capacity: number, names: string[], created: string, meetingPoint: string | null = null) => {
    const ride: Row = {
      id: id(0xd), event_id: event.id, departure_time: iso(departs), travel_mode: mode, meeting_point: meetingPoint,
      capacity, min_capacity: 1, created_by: personId(names[0]), created_at: created,
    };
    t.ride_groups.push(ride);
    names.forEach((n, i) => {
      t.ride_members.push({
        id: id(0xc), ride_id: ride.id, user_id: personId(n), status: "joined",
        role: mode === CARPOOL ? (i === 0 ? "driver" : "rider") : null,
        willing_to_pay: mode === RIDESHARE && i === 0, created_at: iso(new Date(created).getTime() + i * 3 * 60 * 60 * 1000),
      });
    });
    return ride;
  };
  const say = (ride: Row, name: string, message: string, when: string) =>
    t.ride_group_messages.push({ id: id(0x11), ride_id: ride.id, user_id: personId(name), message, created_at: when, updated_at: when });
  const vote = (ride: Row, name: string, option: string) =>
    t.meeting_votes.push({ id: id(0x12), ride_id: ride.id, user_id: personId(name), vote_option: option, created_at: ago(1) });
  const attending = (event: Row, names: string[]) =>
    names.forEach((n) => t.event_access.push({ id: id(0x13), event_id: event.id, user_id: personId(n), granted_via_ride_id: null, granted_at: ago(2) }));

  // --- what is coming up ----------------------------------------------------
  const gala = next(5, 3, 19);
  const e1 = addEvent("Consulting Club Gala", "Ferry Building", "San Francisco", gala, "Black tie, dinner and dancing on the waterfront. Doors at 7.", "Chloe Martin", ago(9));
  const r1 = addRide(e1, sameDay(gala, 18, 15), RIDESHARE, 4, ["Jordan Blake", "Mei Tanaka", VISITOR_NAME], ago(3), "Downtown Berkeley BART OR Haas Courtyard");
  vote(r1, "Jordan Blake", "Haas Courtyard");
  vote(r1, "Mei Tanaka", "Downtown Berkeley BART");
  say(r1, "Jordan Blake", "I'll book an XL if a fourth person joins. Heels and tuxes, so no BART this time.", ago(1, 6));
  say(r1, "Mei Tanaka", "I'm coming from the city side. BART at 6:05 works best for me.", ago(1, 4));
  say(r1, "Jordan Blake", "I'm at Haas until 6. Sam, can you break the tie on the meeting point?", ago(0, 3));
  addRide(e1, sameDay(gala, 18, 30), RIDESHARE, 4, ["Arjun Nair", "Chloe Martin", "Diego Fuentes", "Nora Lindqvist"], ago(5), "Clark Kerr Campus");
  addRide(e1, sameDay(gala, 17, 45), CARPOOL, 5, ["Hannah Weiss", "Omar Siddiqui"], ago(4), "Haas Courtyard");
  attending(e1, ["Theo Laurent", "Aisha Rahman"]);

  const airport = next(0, 4, 13);
  const e2 = addEvent("SFO Airport Run", "SFO International Terminal", "San Francisco", airport, "Flying out on Sunday? Share the ride instead of paying for it alone.", "Rahul Menon", ago(6));
  addRide(e2, sameDay(airport, 10, 30), RIDESHARE, 3, ["Rahul Menon", "Zoe Bennett"], ago(4), "Downtown Berkeley BART");
  addRide(e2, sameDay(airport, 12, 0), RIDESHARE, 4, ["Fatima Noor"], ago(2));

  const trek = next(3, 5, 9, 30);
  const e3 = addEvent("Tech Trek: San Francisco", "Salesforce Park", "San Francisco", trek, "Four office visits in one day. We start together at the park.", "Kevin Park", ago(10));
  addRide(e3, sameDay(trek, 8, 0), CARPOOL, 4, ["Marcus Reid", "Yuki Sato", "Fatima Noor"], ago(5), "Haas Courtyard");
  addRide(e3, sameDay(trek, 8, 15), RIDESHARE, 4, ["Lena Fischer", "Kevin Park"], ago(3), "Downtown Berkeley BART");
  attending(e3, ["Vikram Iyer", "Elena Petrova", "Daniel Osei"]);

  const dumplings = next(4, 8, 18, 30);
  const e4 = addEvent("Dumpling Night", "Oakland Chinatown", "Oakland", dumplings, "Twelve kinds of dumplings, two big tables. Come hungry.", "Yuki Sato", ago(4));
  addRide(e4, sameDay(dumplings, 18, 0), RIDESHARE, 4, ["Yuki Sato", "Grace Kim"], ago(2), "Haas Courtyard");

  const tahoe = next(6, 9, 8);
  const e5 = addEvent("Tahoe Ski Weekend", "Heavenly Village", "South Lake Tahoe", tahoe, "Two days on the slopes. Cabin is sorted, cars are not.", "Priya Raman", ago(14));
  const r5 = addRide(e5, sameDay(tahoe, 4, 30), CARPOOL, 5, ["Priya Raman", "Diego Fuentes", "Hannah Weiss"], ago(8), "Clark Kerr Campus");
  say(r5, "Priya Raman", "Chains and roof box are sorted. One big bag each, please.", ago(2, 5));
  say(r5, "Diego Fuentes", "Coffee is on me for everyone who makes it by 4:30.", ago(2, 1));
  vote(r5, "Priya Raman", "Clark Kerr Campus");
  vote(r5, "Diego Fuentes", "Clark Kerr Campus");
  addRide(e5, sameDay(tahoe, 6, 0), CARPOOL, 4, ["Ben Whitaker", "Zoe Bennett"], ago(6));

  const hike = next(0, 11, 10);
  const e6 = addEvent("Coast Hike", "Cowell Ranch Beach", "Half Moon Bay", hike, "Six easy miles along the bluffs, then tacos.", "Nora Lindqvist", ago(5));
  addRide(e6, sameDay(hike, 8, 45), CARPOOL, 5, ["Nora Lindqvist", "Liam Doyle", "Isaac Cohen"], ago(3), "Haas Courtyard");

  const napa = next(6, 16, 11);
  const e7 = addEvent("Napa Valley Trek", "Oxbow Public Market", "Napa", napa, "Three tastings and lunch at the market. Please do not drive yourself.", "Sofia Rossi", ago(12));
  addRide(e7, sameDay(napa, 9, 15), CARPOOL, 5, ["Sofia Rossi", "Grace Kim", "Mateo Silva", "Amara Okafor"], ago(7), "Downtown Berkeley BART");
  attending(e7, ["Tunde Adeyemi", "Camila Torres", "Rahul Menon", "Anika Shah"]);

  const finals = next(5, 18, 9);
  const e8 = addEvent("Case Competition Finals", "University Avenue", "Palo Alto", finals, "Two Berkeley teams made the final. Nobody has offered a ride yet.", "Arjun Nair", ago(3));
  attending(e8, ["Kevin Park", "Chloe Martin", "Arjun Nair"]);

  // --- the visitor's last two rides: one to settle, one to confirm -----------
  const jazz = past(3, 20);
  const eJazz = addEvent("Jazz Night", "Jack London Square", "Oakland", jazz, "Live trio, late set.", "Amara Okafor", ago(12));
  const rJazz = addRide(eJazz, sameDay(jazz, 19, 15), RIDESHARE, 4, ["Jordan Blake", VISITOR_NAME, "Amara Okafor", "Liam Doyle"], ago(8), "Haas Courtyard");
  say(rJazz, "Amara Okafor", "That second set was worth staying for.", ago(2, 20));
  const pJazz: Row = {
    id: id(0xf), ride_id: rJazz.id, payer_user_id: personId("Jordan Blake"), amount: 46.2, cost_type: "rideshare",
    venmo_link: null, payer_venmo_username: "jordan-blake-demo", created_at: ago(2, 4),
  };
  t.uber_payments.push(pJazz);
  for (const n of ["Amara Okafor", "Liam Doyle"]) {
    t.payment_confirmations.push({ id: id(0x10), uber_payment_id: pJazz.id, user_id: personId(n), confirmed_at: ago(1), created_at: ago(1) });
  }
  t.payment_reminders.push({ id: id(0x14), uber_payment_id: pJazz.id, user_id: VISITOR_ID, reminder_count: 0, last_reminder_sent: null, payment_confirmed: false, created_at: ago(2) });

  const fireside = past(1, 18, 30);
  const eFire = addEvent("Founders Fireside", "Mission Bay", "San Francisco", fireside, "Three founders on what they would do differently.", "Priya Raman", ago(11));
  const rFire = addRide(eFire, sameDay(fireside, 17, 30), RIDESHARE, 4, ["Priya Raman", VISITOR_NAME, "Kevin Park", "Tunde Adeyemi"], ago(6), "Downtown Berkeley BART");
  const sFire: Row = {
    id: id(0x15), ride_id: rFire.id, survey_status: "in_progress", total_members: 4, responses_received: 1,
    survey_deadline: iso(fireside.getTime() + 2.5 * DAY), survey_sent_at: ago(0, 9), reminder_sent_at: null,
    consensus_processed: false, created_at: ago(0, 9), updated_at: ago(0, 9),
  };
  t.ride_attendance_surveys.push(sFire);
  t.ride_attendance_responses.push({
    id: id(0x16), ride_id: rFire.id, survey_id: sFire.id, respondent_user_id: personId("Kevin Park"),
    attended_user_ids: [VISITOR_ID, personId("Priya Raman"), personId("Kevin Park"), personId("Tunde Adeyemi")], responded_at: ago(0, 7),
  });

  // --- twelve weeks of history, for ratings and the admin dashboard ----------
  const history: [string, string, string, number, number, number][] = [
    // name, destination, city, days ago, hour, rides
    ["Oktoberfest Social", "Webster Street", "Alameda", 80, 18, 3],
    ["Welcome Back Mixer", "Fourth Street", "Berkeley", 73, 19, 3],
    ["Angel Island Day", "Tiburon Ferry", "Tiburon", 66, 9, 4],
    ["Healthcare Trek", "Mission Bay", "San Francisco", 59, 8, 4],
    ["Ball Game", "Oracle Park", "San Francisco", 52, 17, 5],
    ["Diwali Dinner", "University Avenue", "Berkeley", 45, 18, 5],
    ["Sonoma Harvest Trip", "Sonoma Plaza", "Sonoma", 38, 10, 6],
    ["Climate Summit", "Moscone West", "San Francisco", 31, 8, 6],
    ["Big Game Tailgate", "Stanford Stadium", "Palo Alto", 25, 11, 8],
    ["Friendsgiving", "Lake Merritt", "Oakland", 18, 17, 6],
    ["Charity Ball", "Yerba Buena Gardens", "San Francisco", 11, 19, 8],
    ["Trivia Night", "Temescal", "Oakland", 6, 19, 5],
  ];
  const berkeley = PEOPLE.filter(([, p]) => p !== "Guest").map(([n]) => n);
  const regulars = berkeley.slice(1, 45);
  const lines = [
    "Uber is booked. See you at the meeting point.", "Running five minutes late, sorry!", "I can take two more bags.",
    "Anyone want to split the ride back?", "Parking there is a nightmare. Glad we shared.", "Thanks for driving!",
    "Payment sent.", "Who is on music?", "Same group for the next one?",
  ];
  const points = ["Haas Courtyard", "Downtown Berkeley BART", "Clark Kerr Campus"];

  history.forEach(([name, destination, city, days, hour, rides], index) => {
    const when = past(days, hour);
    const joinedBy = regulars.slice(0, Math.min(regulars.length, 14 + index * 3));
    const event = addEvent(name, destination, city, when, "", pick(joinedBy), ago(days + 12));
    const crowd = sample(joinedBy, Math.min(joinedBy.length, rides * 4));
    if (index > 2) crowd[1] = VISITOR_NAME;
    for (let r = 0; r < rides; r++) {
      const mode = random() < 0.68 ? RIDESHARE : CARPOOL;
      const names = [...new Set(crowd.splice(0, 2 + Math.floor(random() * 3)))];
      if (names.length === 0) break;
      const ride = addRide(event, sameDay(when, hour - 1, random() < 0.5 ? 0 : 30), mode, 4, names, ago(days + 1 + Math.floor(random() * 6)), pick(points));
      sample(lines, 1 + Math.floor(random() * 4)).forEach((line, k) => say(ride, pick(names), line, ago(days + 1, 9 - k * 2)));

      const completed = names.length > 1 && random() < 0.84;
      if (completed) {
        // Now and then somebody does not turn up, which lowers their rating.
        const absent = names.length > 2 && random() < 0.16 ? names.at(-1) : null;
        names.filter((n) => n !== absent).forEach((n) => t.ride_completions.push({
          id: id(0x17), ride_id: ride.id, user_id: personId(n), vote_count: names.length, total_voters: names.length,
          confirmed_by_consensus: true, completed_at: ago(days - 1),
        }));
        const survey: Row = {
          id: id(0x15), ride_id: ride.id, survey_status: "completed", total_members: names.length, responses_received: names.length,
          survey_deadline: ago(days - 2), survey_sent_at: ago(days), reminder_sent_at: null, consensus_processed: true,
          created_at: ago(days), updated_at: ago(days - 1),
        };
        t.ride_attendance_surveys.push(survey);
        names.forEach((rater) => names.filter((n) => n !== rater && n !== absent && random() < 0.7).forEach((rated) => t.user_ratings.push({
          id: id(0x18), ride_id: ride.id, rater_user_id: personId(rater), rated_user_id: personId(rated),
          rating: random() < 0.78 ? 5 : random() < 0.8 ? 4 : 3, comment: random() < 0.18 ? pick(["On time and good company.", "Great driver.", "Paid back the same day."]) : null,
          created_at: ago(days - 1),
        })));
      }
      if (mode === RIDESHARE && names.length > 1 && random() < 0.85) {
        const payment: Row = {
          id: id(0xf), ride_id: ride.id, payer_user_id: personId(names[0]), amount: Math.round((22 + random() * 58) * 100) / 100,
          cost_type: "rideshare", venmo_link: null, payer_venmo_username: null, created_at: ago(days - 1),
        };
        t.uber_payments.push(payment);
        names.slice(1).forEach((n) => {
          // The visitor owes nothing except the one payment set up above.
          if (n === VISITOR_NAME || random() < 0.86) {
            t.payment_confirmations.push({ id: id(0x10), uber_payment_id: payment.id, user_id: personId(n), confirmed_at: ago(days - 2), created_at: ago(days - 2) });
          }
        });
      }
    }
  });

  // --- interest, invites, email log, feedback --------------------------------
  for (const n of berkeley.slice(0, 51)) {
    for (const e of sample(t.events, 2 + Math.floor(random() * 4))) {
      t.event_interests.push({ id: id(0x19), event_id: e.id, user_id: personId(n), created_at: e.created_at });
    }
  }
  sample(t.ride_groups, 14).forEach((ride, i) => t.ride_invites.push({
    id: id(0x1a), ride_id: ride.id, created_by: ride.created_by, invite_token: uid(0x1f, i + 1),
    invited_email: i % 3 === 0 ? `friend${i + 1}@guest.example` : null, inviter_name: t.profiles.find((p) => p.id === ride.created_by)?.name,
    max_uses: 1, use_count: i % 5 < 3 ? 1 : 0, expires_at: ago(i * 4 - 2), created_at: ago(i * 4 + 1),
  }));
  for (let day = 0; day < 30; day++) {
    const sent = 2 + Math.floor(random() * 7);
    for (let k = 0; k < sent; k++) {
      const ok = random() < 0.97;
      t.email_notification_logs.push({
        id: id(0x1b), ride_id: pick(t.ride_groups).id, message_id: null, recipient_emails: ["hidden@demo.example"], success: ok,
        notification_type: pick(["new_chat_message", "new_chat_message", "member_joined", "member_joined", "payment_request", "meeting_point_changed", "ride_updated"]),
        error_message: ok ? null : "Mailbox full", failed_recipients: ok ? null : ["hidden@demo.example"], sent_at: ago(day, k * 2),
      });
    }
  }
  const feedback: [string, string, string, string, number][] = [
    ["feature", "Let drivers set a luggage limit", "Ski trips fill up with bags before they fill up with people.", "open", 2],
    ["bug", "Chat jumps to the top on my phone", "Happens when I open a ride from a notification.", "in_progress", 5],
    ["compliment", "Saved me $60 on airport rides", "Three trips to SFO this term, never paid more than $15.", "closed", 12],
    ["question", "Can I bring a friend from Stanford?", "Not sure if an invite link works for them.", "resolved", 16],
    ["feature", "Return trips", "I always find a ride there and never one back.", "open", 21],
  ];
  feedback.forEach(([feedback_type, subject, description, status, days], i) => t.feedback_submissions.push({
    id: id(0x1c), user_id: personId(berkeley[i + 3]), feedback_type, subject, description, status, admin_notes: null, ride_id: null,
    contact_email: t.profiles[i + 3].email, created_at: ago(days), updated_at: ago(days),
  }));

  // --- notifications ---------------------------------------------------------
  const notify = (to: string, ride: Row, type: string, title: string, message: string, read: boolean, when: string, metadata: Row | null = null) =>
    t.notifications.push({ id: id(0x1d), user_id: personId(to), ride_id: ride.id, type, title, message, read, metadata, created_at: when });
  notify(VISITOR_NAME, r1, "member_joined", "New member joined", "Mei Tanaka joined your ride group", true, ago(2, 6));
  notify(VISITOR_NAME, rJazz, "payment_amount_entered", "Payment Request", "Jordan Blake paid $46.20 for Jazz Night. Your share is $11.55.", false, ago(2, 4), { uber_payment_id: pJazz.id });
  notify(VISITOR_NAME, rFire, "attendance_survey", "Rate your ride companions", "Your ride to Founders Fireside has ended. Please confirm who showed up.", false, ago(0, 9), { survey_id: sFire.id });
  notify("Priya Raman", r5, "member_joined", "New member joined", "Hannah Weiss joined your ride group", true, ago(3));
  notify("Sofia Rossi", r5, "group_ready", "Ride group almost full!", "Your ride group is 4/5 full", true, ago(4));
  notify("Jordan Blake", rJazz, "payment_confirmed", "Payment Confirmed", "Amara Okafor confirmed payment of $11.55", true, ago(1));

  return t;
}
