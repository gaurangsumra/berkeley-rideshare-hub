import { supabase } from "@/integrations/supabase/client";

// Secure invite flow. The ride_invites table is no longer readable/writable by
// arbitrary clients (see migration 20260625000000_security_hardening): all
// validation, capacity/expiry/single-use checks, joining and use-count
// accounting run server-side in SECURITY DEFINER RPCs. These wrappers cast
// through `any` because the RPCs aren't in the generated Supabase types yet.

export interface InvitePreview {
  valid: boolean;
  reason: string;
  ride_id?: string;
  inviter_name?: string | null;
  invited_email?: string | null;
  departure_time?: string;
  event_id?: string;
  capacity?: number | null;
  event_name?: string;
  event_destination?: string;
}

export interface RedeemResult {
  success: boolean;
  reason: string;
  ride_id?: string;
  invited_email?: string;
}

// Read-only preview of an invite for display on the auth / onboarding screens.
export async function getInvitePreview(token: string): Promise<InvitePreview | null> {
  // `as never` casts work around the RPCs not being in the generated types yet.
  const { data, error } = await supabase.rpc('get_invite_preview' as never, { _token: token } as never);
  if (error || !data) return null;
  return data as InvitePreview;
}

// Atomically validate and redeem an invite for the signed-in user.
export async function redeemInvite(token: string): Promise<RedeemResult> {
  const { data, error } = await supabase.rpc('redeem_ride_invite' as never, { _token: token } as never);
  if (error || !data) {
    return { success: false, reason: 'error' };
  }
  return data as RedeemResult;
}

// Maps a server-side failure reason to a user-facing message.
export function inviteErrorMessage(result: { reason: string; invited_email?: string | null }): string {
  switch (result.reason) {
    case 'unauthenticated':
      return 'Please sign in to join this ride';
    case 'expired':
      return 'This invite link has expired';
    case 'used_up':
      return 'This invite link has been fully used';
    case 'email_mismatch':
      return result.invited_email
        ? `This invite is for ${result.invited_email}. Please sign in with that email.`
        : 'This invite is for a different email address';
    case 'departed':
      return 'This ride has already departed';
    case 'full':
      return 'This ride is at full capacity';
    case 'invalid':
      return 'Invalid invite link';
    default:
      return 'Failed to process invite link';
  }
}
