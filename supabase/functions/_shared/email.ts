// Email goes through Resend. Without RESEND_API_KEY nothing is sent, and
// callers carry on: the notice in the app and the invite link still work.
//
// Set EMAIL_FROM when the sending domain changes. Resend only accepts a domain
// that has been verified in its dashboard.

const KEY = Deno.env.get('RESEND_API_KEY');
const FROM = Deno.env.get('EMAIL_FROM') ?? 'Berkeley Rides <notifications@berkeleyrides.com>';

export interface Email {
  subject: string;
  /** Plain text. Escaped before it goes into the message. */
  lines: string[];
  button: { label: string; url: string };
}

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const html = ({ subject, lines, button }: Email) => `<!doctype html>
<html><body style="margin:0;padding:24px;background:#f3f7fb;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;color:#003262">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${escape(subject)}</h1>
${lines.map((line) => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${escape(line)}</p>`).join('\n')}
<p style="margin:24px 0 0"><a href="${escape(button.url)}" style="display:inline-block;padding:12px 20px;background:#003262;color:#fff;text-decoration:none;border-radius:8px;font-weight:600">${escape(button.label)}</a></p>
</div>
<p style="max-width:520px;margin:16px auto 0;font-size:13px;color:#5b7690">You get this because you are in a ride on Berkeley Rides.</p>
</body></html>`;

/** One message per address, so riders never see each other's. */
export async function sendEmail(to: string[], email: Email): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  if (!KEY) return { sent: false, skipped: true };
  if (to.length === 0) return { sent: true };

  const body = to.map((address) => ({
    from: FROM,
    to: [address],
    subject: email.subject,
    html: html(email),
    text: [...email.lines, `${email.button.label}: ${email.button.url}`].join('\n\n'),
  }));
  try {
    const response = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return { sent: true };
    const error = `Resend answered ${response.status}: ${(await response.text()).slice(0, 300)}`;
    console.error(error);
    return { sent: false, error };
  } catch (error) {
    console.error(error);
    return { sent: false, error: String(error) };
  }
}
