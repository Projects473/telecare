/*
 * Email delivery for Telecare Grenada.
 *
 * Two ways to send (the first one configured is used):
 *   1. Brevo HTTP API (works on hosts that block SMTP, such as Render's free plan):
 *        BREVO_API_KEY, MAIL_FROM  (MAIL_FROM must be a sender verified in Brevo)
 *   2. Any SMTP provider:
 *        SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS, MAIL_FROM
 *
 * Without either, emails are not sent; they are recorded in the owner's Email log
 * (with any sign-in links removed) so the workflow can still be demonstrated.
 *
 * Privacy: emails never contain diagnoses, notes, results, medicines or message text.
 * They say that something happened and ask the person to sign in (HIPAA minimum necessary).
 */
const nodemailer = require('nodemailer');

const BREVO_KEY = process.env.BREVO_API_KEY || '';
const HOST = process.env.SMTP_HOST || '';
const PORT = Number(process.env.SMTP_PORT || 587);
const FROM = process.env.MAIL_FROM || process.env.SMTP_USER || 'Telecare Grenada <no-reply@telecare.gd>';
const transport = !BREVO_KEY && HOST ? nodemailer.createTransport({
  host: HOST, port: PORT, secure: PORT === 465, requireTLS: PORT !== 465,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
  tls: { minVersion: 'TLSv1.2' }, connectionTimeout: 15000, greetingTimeout: 15000
}) : null;
const PROVIDER = BREVO_KEY ? 'Brevo' : transport ? 'SMTP' : null;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
function parseFrom(f) { const m = String(f).match(/^\s*(.*?)\s*<([^>]+)>\s*$/); return m ? { name: m[1].replace(/^"|"$/g, '') || 'Telecare Grenada', email: m[2] } : { name: 'Telecare Grenada', email: String(f).trim() }; }

function render({ title, lines = [], button, footer }) {
  const text = [title, '', ...lines, button ? '\n' + button.label + ': ' + button.url : '', '', footer || 'You are receiving this because you have a Telecare Grenada account.'].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f3f6f6;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#0f1c1a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;border:1px solid #e2e9e7;overflow:hidden">
<tr><td style="background:#0f766e;padding:18px 24px;color:#ffffff;font-weight:700;font-size:16px;letter-spacing:-.01em">Telecare Grenada</td></tr>
<tr><td style="padding:26px 24px 8px"><h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;letter-spacing:-.02em">${esc(title)}</h1>
${lines.map(l => `<p style="margin:0 0 10px;font-size:15px;line-height:1.55;color:#33413f">${esc(l)}</p>`).join('')}
${button ? `<p style="margin:20px 0 8px"><a href="${esc(button.url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:12px">${esc(button.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 24px 24px;font-size:12px;line-height:1.5;color:#8b979d">${esc(footer || 'You are receiving this because you have a Telecare Grenada account. For your privacy, health details are only shown after you sign in. For emergencies, call 911.')}</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}

/* Returns { status: 'sent' | 'not_configured' | 'failed', error? } and never throws. */
async function send({ to, subject, title, lines, button, footer }) {
  if (!to) return { status: 'failed', error: 'no recipient' };
  if (!PROVIDER) return { status: 'not_configured' };
  const { text, html } = render({ title: title || subject, lines, button, footer });
  try {
    if (BREVO_KEY) {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', signal: ctl.signal,
        headers: { 'api-key': BREVO_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: parseFrom(FROM), to: [{ email: to }], subject, htmlContent: html, textContent: text }) }).finally(() => clearTimeout(t));
      if (!r.ok) { const b = await r.json().catch(() => ({})); return { status: 'failed', error: ('Brevo ' + r.status + ': ' + (b.message || b.code || '')).slice(0, 200) }; }
      return { status: 'sent' };
    }
    await transport.sendMail({ from: FROM, to, subject, text, html });
    return { status: 'sent' };
  } catch (e) { return { status: 'failed', error: String(e.name === 'AbortError' ? 'Timed out' : (e.message || e)).slice(0, 200) }; }
}
module.exports = { send, configured: !!PROVIDER, from: FROM, provider: PROVIDER };
