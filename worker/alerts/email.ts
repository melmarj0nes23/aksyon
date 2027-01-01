import type { Env } from '../types';

export interface EmailItem {
  heading: string;
  lines: string[];
  photoUrl?: string | null;
  links?: Array<{ label: string; url: string }>;
}

export interface Email {
  to: string[];
  subject: string;
  intro: string;
  items: EmailItem[];
  button?: { label: string; url: string };
  footer: string;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toHtml(mail: Email): string {
  const items = mail.items
    .map((item) => {
      const photo = item.photoUrl
        ? `<img src="${esc(item.photoUrl)}" alt="Report photo" width="240" style="display:block;max-width:100%;border-radius:8px;margin:8px 0" />`
        : '';
      const lines = item.lines.map((l) => `<div style="color:#5F5C55">${esc(l)}</div>`).join('');
      const links = (item.links || [])
        .map((l) => `<a href="${esc(l.url)}" style="color:#C81E28;margin-right:14px">${esc(l.label)}</a>`)
        .join('');
      return `<div style="border-top:1px solid #E5E2DA;padding:14px 0"><strong>${esc(item.heading)}</strong>${lines}${photo}<div style="margin-top:6px">${links}</div></div>`;
    })
    .join('');
  const button = mail.button
    ? `<p><a href="${esc(mail.button.url)}" style="display:inline-block;background:#15171A;color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px">${esc(mail.button.label)}</a></p>`
    : '';
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#15171A;max-width:560px;margin:0 auto;padding:16px"><p>${esc(mail.intro)}</p>${items}${button}<p style="font-size:12px;color:#5F5C55">${esc(mail.footer)}</p></div>`;
}

function toText(mail: Email): string {
  const items = mail.items.map((item) =>
    [item.heading, ...item.lines, ...(item.links || []).map((l) => `${l.label}: ${l.url}`)].join('\n')
  );
  const button = mail.button ? [`${mail.button.label}: ${mail.button.url}`] : [];
  return [mail.intro, ...items, ...button, mail.footer].join('\n\n');
}

export type SendResult = 'sent' | 'rejected' | 'stop';

/** 'rejected' = this email is bad, try the others. 'stop' = the email service is refusing us, try again next run. */
export async function sendEmail(env: Env, mail: Email): Promise<SendResult> {
  const html = toHtml(mail);
  const text = toText(mail);
  // One copy each, so admins don't see each other's email addresses
  const body = JSON.stringify(
    mail.to.map((to) => ({ from: env.ALERT_FROM_EMAIL, to: [to], subject: mail.subject, html, text }))
  );
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const key = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');

  try {
    const res = await fetch('https://api.resend.com/emails/batch', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (res.ok) return 'sent';
    console.error(`Alert email failed with status ${res.status}`);
    return res.status === 400 || res.status === 422 ? 'rejected' : 'stop';
  } catch (err) {
    console.error('Alert email failed', err instanceof Error ? err.message : err);
    return 'stop';
  }
}
