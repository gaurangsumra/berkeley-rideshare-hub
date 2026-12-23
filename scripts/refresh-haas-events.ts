// Rewrites the calendar snapshot the site falls back to when the haas-events
// function is unavailable. Run with: npm run refresh-events
import { writeFileSync } from "node:fs";
import { HAAS_FEED_URL, parseHaasFeed } from "../netlify/shared/haas-feed";

const response = await fetch(HAAS_FEED_URL);
if (!response.ok) throw new Error(`Campus Groups answered ${response.status}`);
const events = parseHaasFeed(await response.text());
if (events.length === 0) throw new Error("The feed had no upcoming events; keeping the old snapshot");
writeFileSync("src/data/haas-events.json", JSON.stringify(events, null, 2) + "\n");
console.log(`Saved ${events.length} upcoming events`);
