import nodemailer from 'nodemailer';

// Vercel serverless function: receives the /contact-us form and emails it to contact@brainboard.co.
// Email transport is chosen from the environment (Vercel → Settings → Environment Variables):
//
//  A) Google Workspace / Gmail SMTP (used when SMTP_USER and SMTP_PASS are set)
//     SMTP_USER     the Workspace mailbox that sends, e.g. website@brainboard.co
//     SMTP_PASS     a Google "app password" for that mailbox (spaces are ignored)
//     CONTACT_FROM  optional display sender; must be SMTP_USER or one of its aliases.
//                   Default: "Brainboard Website <SMTP_USER>"
//     SMTP_HOST / SMTP_PORT / SMTP_SECURE  optional overrides (default smtp.gmail.com / 465 / true)
//
//  B) Resend (used otherwise)
//     RESEND_API_KEY  API key from https://resend.com (sending domain must be verified there)
//     CONTACT_FROM    verified sender, e.g. "Brainboard Website <no-reply@brainboard.co>"
const TO = 'contact@brainboard.co';
const SUBJECT = '[Brainboard] Website form submission';
const ALLOWED_ORIGIN = /^https?:\/\/((www\.)?brainboard\.co|localhost(:\d+)?|[\w-]+\.vercel\.app)$/;

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneLine = (v) => v.replace(/[\r\n]+/g, ' ');

export default async function handler(req, res) {
  const wantsJSON = (req.headers['content-type'] || '').includes('application/json');
  const reply = (status, body, redirect) => {
    if (!wantsJSON && redirect) { res.statusCode = 303; res.setHeader('Location', redirect); return res.end(); }
    return res.status(status).json(body);
  };

  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'Method not allowed' }); }
  const origin = req.headers.origin;
  if (origin && !ALLOWED_ORIGIN.test(origin)) return res.status(403).json({ ok: false, error: 'Forbidden' });

  const b = req.body && typeof req.body === 'object' ? req.body : {};
  // Honeypot: real visitors never fill this hidden field. Pretend success for bots.
  if (clean(b.website, 200)) return reply(200, { ok: true }, '/contact-us?sent=1');

  const firstName = oneLine(clean(b['First-Name'], 256));
  const lastName = oneLine(clean(b['Last-Name'], 256));
  const email = oneLine(clean(b['Email-Address'], 256));
  const company = oneLine(clean(b['Company-Name'], 256));
  const message = clean(b['Message'], 5000);

  if (!firstName || !lastName || !company || !message || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return reply(400, { ok: false, error: 'Please fill in all fields with a valid email address.' }, '/contact-us?error=1');
  }
  const smtp = process.env.SMTP_USER && process.env.SMTP_PASS;
  if (!smtp && !(process.env.RESEND_API_KEY && process.env.CONTACT_FROM)) {
    console.error('contact form: email is not configured (set SMTP_USER/SMTP_PASS or RESEND_API_KEY/CONTACT_FROM)');
    return reply(500, { ok: false, error: 'Email is not configured.' }, '/contact-us?error=1');
  }

  const text = [
    'New message from the brainboard.co contact form.',
    '',
    `Name:    ${firstName} ${lastName}`,
    `Email:   ${email}`,
    `Company: ${company}`,
    '',
    'Message:',
    message,
    '',
    '--',
    `Sent ${new Date().toISOString()}${req.headers.referer ? ` from ${req.headers.referer}` : ''}`,
  ].join('\n');

  try {
    if (smtp) {
      const port = Number(process.env.SMTP_PORT || 465);
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port,
        secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS.replace(/\s+/g, '') },
      });
      await transport.sendMail({
        from: process.env.CONTACT_FROM || `Brainboard Website <${process.env.SMTP_USER}>`,
        to: TO,
        replyTo: email,
        subject: SUBJECT,
        text,
      });
    } else {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: process.env.CONTACT_FROM, to: [TO], reply_to: email, subject: SUBJECT, text }),
      });
      if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 300)}`);
    }
  } catch (e) {
    console.error('contact form: send failed', e.message);
    return reply(502, { ok: false, error: 'Could not send your message. Please try again.' }, '/contact-us?error=1');
  }
  return reply(200, { ok: true }, '/contact-us?sent=1');
}
