import { HAAS_FEED_URL, parseHaasFeed } from "../shared/haas-feed";

// GET /.netlify/functions/haas-events
// Campus Groups does not allow browsers on other sites to read its calendar, so
// this fetches it, trims it and lets Netlify's cache absorb the traffic.
export default async () => {
  try {
    const response = await fetch(HAAS_FEED_URL, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Campus Groups answered ${response.status}`);
    return Response.json(parseHaasFeed(await response.text()), {
      headers: {
        "Cache-Control": "public, max-age=300",
        "Netlify-CDN-Cache-Control": "public, durable, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("haas-events:", error);
    return Response.json({ error: "The Haas calendar is not available right now" }, { status: 502 });
  }
};
