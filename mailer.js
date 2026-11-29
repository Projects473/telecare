/*
 * Email delivery for Telecare Grenada.
 *
 * Configure any SMTP provider with environment variables:
 *   SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS, MAIL_FROM
 * Works with Gmail / Google Workspace (app password), Microsoft 365, Zoho, Brevo, Resend, Postmark, Mailgun...
 *
 * Without SMTP settings, emails are not sent; they are recorded in the owner's Email log
 * (with any sign-in links removed) so the workflow can still be demonstrated.
 *
 * Privacy: emails never contain diagnoses, notes, results, medicines or message text.
 * They say that something happened and ask the person to sign in (HIPAA minimum necessary).
 */
const nodemailer = require('nodemailer');

const HOST = process.env.SMTP_HOST || '';
const PORT = Number(process.env.SMTP_PORT || 587);
const FROM = process.env.MAIL_FROM || process.env.SMTP_USER || 'Telecare Grenada <no-reply@telecare.gd>';
const transport = HOST ? nodemailer.createTransport({
  host: HOST, port: PORT, secure: PORT === 465, requireTLS: PORT !== 465,
  auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
  tls: { minVersion: 'TLSv1.2' }
}) : null;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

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
  if (!transport) return { status: 'not_configured' };
  try {
    const { text, html } = render({ title: title || subject, lines, button, footer });
    await transport.sendMail({ from: FROM, to, subject, text, html });
    return { status: 'sent' };
  } catch (e) { return { status: 'failed', error: String(e.message || e).slice(0, 200) }; }
}
module.exports = { send, configured: !!transport, from: FROM };
