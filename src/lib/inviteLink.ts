import { FunctionsHttpError } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface InviteResult {
  inviteLink: string;
  /** The link was also emailed to the address given */
  emailSent: boolean;
  /** They already have an account, so they were invited inside the app instead */
  existingUser?: boolean;
}

/** Creates a one-time link into a ride, and emails it if an address is given. */
export async function createInvite(rideId: string, recipientEmail?: string): Promise<InviteResult> {
  const { data, error } = await supabase.functions.invoke("send-ride-invite", { body: { rideId, recipientEmail, linkOnly: !recipientEmail } });
  if (error) {
    const body = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
    throw new Error(body?.error ?? "The invite could not be created. Try again in a minute.");
  }
  return data;
}
