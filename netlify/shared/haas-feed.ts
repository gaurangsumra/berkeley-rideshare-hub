import ICAL from "ical.js";

export const HAAS_FEED_URL = "https://haas.campusgroups.com/ical/haas/ical_haas.ics";

export interface FeedEvent {
  uid: string;
  title: string;
  startDate: string;
  endDate: string;
  /** null when Campus Groups hides it behind its own sign-in */
  location: string | null;
  description: string;
  url: string;
}

// Group chat invites are meant for people who opened the Campus Groups page.
const CHAT_LINK = /https?:\/\/(?:chat\.whatsapp\.com|wa\.me|groupme\.com|discord\.gg|join\.slack\.com|t\.me)\/\S*/gi;

const tidy = (text: string) =>
  text
    .replace(/[\u200b\u200c\u200d\ufeff]/g, "")
    .replace(/\n?-{3,}\s*\n?Event Details:[\s\S]*$/, "")
    .replace(CHAT_LINK, "(link on Campus Groups)")
    .trim();

const HOUR = 60 * 60 * 1000;

/** Upcoming, in-person events from the public Campus Groups calendar. */
export function parseHaasFeed(ics: string, now = new Date()): FeedEvent[] {
  const calendar = new ICAL.Component(ICAL.parse(ics));
  const events: FeedEvent[] = [];

  for (const component of calendar.getAllSubcomponents("vevent")) {
    try {
      const event = new ICAL.Event(component);
      const start = event.startDate.toJSDate();
      const end = event.endDate?.toJSDate() ?? start;
      const title = tidy(event.summary ?? "");
      const location = tidy(event.location ?? "");
      if (end < now || !title || /^test$/i.test(title)) continue;
      // Clubs also post month-long sign-up windows here. Those have started
      // already and nobody needs a ride to them.
      if (start.getTime() < now.getTime() - 12 * HOUR) continue;
      if (/^(online|virtual|zoom)\b/i.test(location)) continue;

      events.push({
        uid: event.uid,
        title,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        location: !location || /sign in to download/i.test(location) ? null : location,
        description: tidy(event.description ?? "").slice(0, 1200),
        url: String(component.getFirstPropertyValue("url") ?? ""),
      });
    } catch {
      // One malformed entry should not hide the rest of the calendar.
    }
  }

  return events.sort((a, b) => a.startDate.localeCompare(b.startDate));
}
