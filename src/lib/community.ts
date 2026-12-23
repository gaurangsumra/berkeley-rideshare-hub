import { isDemoMode } from "@/demo/mode";

// Single definition of who counts as a Berkeley user in the UI. The database
// makes its own decision from the signed session token (see the
// community_access migration); this only controls what the screens offer.
export function isBerkeleyEmail(email?: string | null): boolean {
  if (!email) return false;
  const address = email.toLowerCase();
  return address.endsWith("@berkeley.edu") || (isDemoMode() && address.endsWith("@demo.example"));
}
