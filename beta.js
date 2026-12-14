/*
 * Telecare closed beta: confidentiality and copyright notice, sign-up screening and owner verification.
 * © 2026 Savvy Tech (Greg Hosten), Grenada. All rights reserved. Confidential.
 *
 * Changing the notice: edit TERMS below and raise TERMS.version (e.g. '2026-12-b').
 * Everyone who accepted an older version is asked to accept the new one at their next sign-in.
 */
const crypto = require('crypto');

const TERMS = {
  version: '2026-12-a',
  title: 'Telecare Beta: Confidentiality and Copyright Notice',
  intro: 'Telecare is in a closed beta. Please read this notice carefully. You must agree to it to create an account, and your access starts only after the Telecare team verifies you.',
  sections: [
    { h: 'Who owns Telecare', p: 'Telecare, including its software, source code, design, screens, workflows, text, graphics, logos, name and documentation, is the copyright and confidential property of Savvy Tech (Greg Hosten), Grenada. © 2026 Savvy Tech. All rights reserved. Nothing in this beta gives you any ownership of, or licence to, Telecare beyond using it to take part in the beta.' },
    { h: 'What you may do', p: 'Use Telecare only to take part in this beta and to give feedback to the Telecare team.' },
    { h: 'What you must not do', list: [
      'Copy, screenshot, record, download or share any part of Telecare with anyone outside the beta.',
      'Publish, sell, license or show Telecare, its features, pricing or plans to others without written permission from Savvy Tech.',
      'Copy, reverse-engineer, decompile, scrape or recreate Telecare or any part of it, or use it to build or improve another product.',
      'Share your sign-in, let anyone else use your account, or try to reach parts of Telecare you were not given access to.'] },
    { h: 'Monitoring', p: 'Every account is personal. Sign-ins, devices and actions are recorded, and each screen carries a faint watermark that identifies your account, so any copy or screenshot can be traced back to the account it came from.' },
    { h: 'If you break these terms', list: [
      'Your access is ended immediately, without notice.',
      'Your account, its activity record and any copies traced to it may be kept and used as evidence.',
      'Savvy Tech may take legal action against you, including claims for damages, legal costs and court orders to stop the misuse, under the copyright, confidentiality and other laws of Grenada and of any country where the misuse happens.'] },
    { h: 'Feedback', p: 'Ideas, suggestions and feedback you give about Telecare may be used to improve it, without payment to you.' },
    { h: 'Test version, not for medical care', p: 'This is a test version. Do not enter real medical information, and do not rely on Telecare for medical decisions. In an emergency, call 911 or go to the nearest A&E.' },
    { h: 'Access', p: 'Access is given only after the Telecare team verifies your account, and can be paused or withdrawn at any time.' }
  ],
  agree: 'I have read and agree to the Telecare Beta Confidentiality and Copyright Notice. I understand that sharing or copying Telecare can lead to my access being ended and to legal action.'
};

/* Throwaway inboxes are a common way to create untraceable accounts. */
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io',
  'yopmail.com', 'yopmail.net', 'trashmail.com', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc', 'mintemail.com', 'throwawaymail.com', 'fakeinbox.com', 'mohmal.com',
  'emailondeck.com', 'tempail.com', 'tempr.email', 'discard.email', 'mailnesia.com', 'spamgourmet.com', 'mytemp.email', 'burnermail.io', 'inboxkitten.com', 'mail.tm', 'tmpmail.org', 'tmail.ws', 'moakt.com', 'luxusmail.org']);
const isDisposable = email => DISPOSABLE.has(String(email).split('@')[1] || '');

/* Bot checks on the sign-up form: a hidden field people never see (bots fill it) and a minimum time on the form. */
function botCheck(b) {
  if (String(b.website || '').trim()) return 'honeypot';
  const ms = Number(b.formMs);
  if (Number.isFinite(ms) && ms >= 0 && ms < 2500) return 'too fast';
  return null;
}

/* Proof of acceptance, kept with the account: version, time, a one-way hash of the network address, and the browser. */
function acceptance(req) {
  return { termsVersion: TERMS.version, termsAcceptedAt: Date.now(), termsIpHash: crypto.createHash('sha256').update('tc-terms|' + (req.ip || '')).digest('hex').slice(0, 24),
    termsUa: String(req.headers['user-agent'] || '').slice(0, 160) };
}

module.exports = { TERMS, isDisposable, botCheck, acceptance };
