// Supabase pauses a free project after about a week without database activity.
// This runs one small query four times a day, so the project stays up even when
// nobody signs in. https://supabase.com/docs/guides/platform/free-project-pausing

// Both values are public: they ship in the site's own JavaScript.
const url = process.env.VITE_SUPABASE_URL ?? "https://rfiprbhinkofscupecgw.supabase.co";
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJmaXByYmhpbmtvZnNjdXBlY2d3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzEwMDI2MTcsImV4cCI6MjA4NjU3ODYxN30.ey1t9Z_3A_SrBrdJnkx0UGEoKWbtvalG35oZ1KeyNVM";

export default async () => {
  const response = await fetch(`${url}/rest/v1/rpc/keep_awake`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: "{}",
  });
  const body = await response.text();
  // Throwing marks the run as failed in Netlify's function log.
  if (!response.ok) throw new Error(`keep-awake got ${response.status}: ${body.slice(0, 200)}`);
  console.log(`keep-awake: database answered ${body}`);
};

export const config = { schedule: "23 */6 * * *" };
