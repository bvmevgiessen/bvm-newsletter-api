import fs from 'node:fs';
import { Resend } from 'resend';
import type { Newsletter, NewsletterItem } from '../models/newsletter.js';
import { deDate } from './pdf_builder.js';

const TERRACOTTA = '#c0431d';
const FOREST = '#1e3d34';
const AMBER = '#d97706';
const CREAM = '#faf8f5';

export function sender(): string {
  const name = process.env.SENDER_NAME || 'BVM e.V.';
  const addr = process.env.SENDER_EMAIL || 'onboarding@resend.dev';
  return `${name} <${addr}>`;
}

export function publicBase(): string {
  return (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
}

export function mailConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || '').trim());
}

function esc(text: string): string {
  return (text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function shell(inner: string, preheader: string): string {
  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:${CREAM};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
       style="background-color:${CREAM};padding:24px 12px;">
  <tr><td align="center">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"
           style="width:600px;max-width:600px;background-color:#ffffff;border-radius:14px;overflow:hidden;
                  font-family:Helvetica,Arial,sans-serif;">
      ${inner}
    </table>
  </td></tr>
</table>
</body></html>`;
}

function header(title: string, subtitle: string): string {
  return `
<tr><td style="background-color:${TERRACOTTA};padding:32px 32px 26px 32px;">
  <p style="margin:0 0 10px 0;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#ffe3d2;">
    BVM e.V. &middot; Quartals-Newsletter</p>
  <h1 style="margin:0;font-family:Georgia,serif;font-size:28px;line-height:34px;color:#ffffff;">
    ${esc(title)}</h1>
  <p style="margin:8px 0 0 0;font-family:Georgia,serif;font-style:italic;font-size:15px;color:#fde7d9;">
    ${esc(subtitle)}</p>
</td></tr>
<tr><td style="height:5px;background-color:${FOREST};font-size:0;line-height:0;">&nbsp;</td></tr>`;
}

function footer(unsubscribeUrl = ''): string {
  const unsub = unsubscribeUrl
    ? `<p style="margin:14px 0 0 0;font-size:11px;color:#9fc3b3;">Newsletter nicht mehr erhalten? <a href="${esc(unsubscribeUrl)}" style="color:#ffc78f;">Hier abmelden</a>.</p>`
    : '';
  const linkStyle = 'color:#ffc78f;text-decoration:none;';
  return `
<tr><td style="background-color:${FOREST};padding:28px 32px;">
  <p style="margin:0;font-family:Georgia,serif;font-size:17px;color:#ffffff;">Bildung und Verst&auml;ndigung Mittelhessen e.V. (BVM e.V.)</p>
  <p style="margin:6px 0 14px 0;font-size:13px;line-height:19px;color:#cfe3d8;">
    Gie&szlig;en &amp; Wetzlar, Hessen &middot;
    <a href="https://bvm-ev.de" style="${linkStyle}">bvm-ev.de</a>
  </p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:12px;line-height:19px;color:#cfe3d8;">
    <tr>
      <td width="50%" valign="top" style="padding:0 10px 8px 0;">
        <strong style="color:#ffffff;">Standorte &amp; Verwaltung</strong><br>
        Gie&szlig;en: <a href="mailto:giessen@bvm-ev.de" style="${linkStyle}">giessen@bvm-ev.de</a><br>
        Wetzlar: <a href="mailto:wetzlar@bvm-ev.de" style="${linkStyle}">wetzlar@bvm-ev.de</a><br>
        Vorstand: <a href="mailto:vorstand@bvm-ev.de" style="${linkStyle}">vorstand@bvm-ev.de</a><br>
        Buchhaltung: <a href="mailto:buchhaltung@bvm-ev.de" style="${linkStyle}">buchhaltung@bvm-ev.de</a>
      </td>
      <td width="50%" valign="top" style="padding:0 0 8px 10px;">
        <strong style="color:#ffffff;">Unsere Plattformen</strong><br>
        Dialog Gie&szlig;en: <a href="mailto:dialog.giessen@bvm-ev.de" style="${linkStyle}">dialog.giessen@bvm-ev.de</a><br>
        Dialog Wetzlar: <a href="mailto:dialog.wetzlar@bvm-ev.de" style="${linkStyle}">dialog.wetzlar@bvm-ev.de</a><br>
        Integration: <a href="mailto:integration@bvm-ev.de" style="${linkStyle}">integration@bvm-ev.de</a><br>
        Jugend: <a href="mailto:jugend@bvm-ev.de" style="${linkStyle}">jugend@bvm-ev.de</a>
      </td>
    </tr>
  </table>
  ${unsub}
</td></tr>`;
}

function button(label: string, url: string, color = TERRACOTTA): string {
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0;">
  <tr><td style="background-color:${color};border-radius:9px;">
    <a href="${esc(url)}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:bold;
       color:#ffffff;text-decoration:none;">${esc(label)}</a>
  </td></tr>
</table>`;
}

export function confirmationHtml(confirmUrl: string): string {
  const inner =
    header('Nur noch ein Klick!', 'Bitte bestätige deine Anmeldung') +
    `
<tr><td style="padding:32px;">
  <p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:#1c1b1f;">
    Hallo und herzlich willkommen!</p>
  <p style="margin:0 0 16px 0;font-size:15px;line-height:24px;color:#44403c;">
    Du m&ouml;chtest unseren Quartals-Newsletter erhalten – wunderbar, wir freuen uns sehr.
    Aus Datenschutzgr&uuml;nden (Double-Opt-In) brauchen wir noch deine Best&auml;tigung.</p>
  ${button('Anmeldung jetzt bestätigen', confirmUrl)}
  <p style="margin:16px 0 0 0;font-size:13px;line-height:20px;color:#78716c;">
    Direkt danach schicken wir dir die <strong>aktuelle Ausgabe</strong> mit allen Events und
    Blogbeitr&auml;gen der letzten drei Monate – inklusive PDF zum Aufbewahren.</p>
  <p style="margin:18px 0 0 0;font-size:12px;line-height:18px;color:#a8a29e;">
    Du hast dich nicht angemeldet? Dann ignoriere diese E-Mail einfach – ohne Best&auml;tigung
    speichern wir dauerhaft nichts und senden dir nichts zu.
  </p>
</td></tr>` +
    footer();
  return shell(
    inner,
    'Bitte bestätige deine Newsletter-Anmeldung bei Bildung und Verständigung Mittelhessen e.V. (BVM e.V.)'
  );
}

function itemRows(items: NewsletterItem[], accent: string, limit = 4): string {
  return items
    .slice(0, limit)
    .map((item) => {
      let meta = esc(deDate(item.date || ''));
      if (item.location) meta += ` &middot; ${esc(item.location)}`;
      else if (item.partner_name) meta += ` &middot; ${esc(item.partner_name)}`;
      const imgCell = item.image
        ? `<img src="${esc(item.image)}" width="120" alt="" style="display:block;width:120px;height:84px;object-fit:cover;border-radius:8px;">`
        : '';
      return `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
       style="margin:0 0 16px 0;border-left:4px solid ${accent};background-color:#ffffff;">
  <tr>
    <td width="132" valign="top" style="padding:10px 12px 10px 14px;">${imgCell}</td>
    <td valign="top" style="padding:10px 6px 10px 0;">
      <p style="margin:0 0 4px 0;font-size:12px;font-weight:bold;color:${accent};">${meta}</p>
      <p style="margin:0 0 6px 0;font-family:Georgia,serif;font-size:16px;line-height:21px;color:#1c1b1f;">
        <strong>${esc(item.title)}</strong></p>
      <p style="margin:0;font-size:13px;line-height:19px;color:#57534e;">
        ${esc((item.summary || '').slice(0, 190))}</p>
    </td>
  </tr>
</table>`;
    })
    .join('');
}

function sectionTitle(number: string, title: string, accent: string): string {
  return `
<p style="margin:26px 0 14px 0;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;
          color:${accent};border-bottom:2px solid ${accent};padding-bottom:7px;">
  ${number} &nbsp; ${esc(title)}</p>`;
}

export function issueHtml(
  newsletter: Newsletter,
  unsubscribeUrl: string,
  downloadUrl: string
): string {
  const paras = (newsletter.editorial || '')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 2);
  const editorial = paras
    .map(
      (p) =>
        `<p style="margin:0 0 12px 0;font-family:Georgia,serif;font-size:15px;line-height:24px;color:#292524;">${esc(p)}</p>`
    )
    .join('');

  const events = newsletter.events || [];
  const blogs = newsletter.blogs || [];
  const upcoming = newsletter.upcoming || [];

  let upcomingHtml = '';
  if (upcoming.length > 0) {
    const lis = upcoming
      .map(
        (u) =>
          `<li style="margin:0 0 7px 0;font-size:14px;line-height:20px;color:#292524;"><strong>${esc(deDate(u.date || ''))}</strong> — ${esc(u.title)}${u.location ? ` &middot; ${esc(u.location)}` : ''}</li>`
      )
      .join('');
    upcomingHtml =
      sectionTitle('04', 'Was kommt als Nächstes?', TERRACOTTA) +
      `<p style="margin:0 0 12px 0;font-size:14px;line-height:21px;color:#57534e;">${esc(newsletter.teaser_intro || '')}</p><ul style="margin:0;padding-left:20px;">${lis}</ul>`;
  }

  const inner =
    header(newsletter.issue_title || 'Newsletter', `Ausgabe ${newsletter.issue_period || ''}`) +
    `
<tr><td style="padding:30px 32px 34px 32px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:#fff8f0;border-left:4px solid ${AMBER};border-radius:8px;">
    <tr><td style="padding:20px 22px;">
      <p style="margin:0 0 10px 0;font-size:12px;letter-spacing:1.6px;text-transform:uppercase;color:${TERRACOTTA};">
        01 &nbsp; Editorial der Redaktion</p>
      ${editorial}
      <p style="margin:6px 0 0 0;font-family:Georgia,serif;font-style:italic;font-size:14px;color:${TERRACOTTA};">
        Herzlich, Ihre Redaktion</p>
    </td></tr>
  </table>

  ${sectionTitle('02', `Unsere Events (${events.length})`, FOREST)}
  ${itemRows(events, TERRACOTTA) || '<p style="font-size:14px;color:#78716c;">Keine Veranstaltungen in diesem Zeitraum.</p>'}

  ${sectionTitle('03', `Stimmen aus dem Blog (${blogs.length})`, AMBER)}
  ${itemRows(blogs, AMBER) || '<p style="font-size:14px;color:#78716c;">Keine Blogbeiträge in diesem Zeitraum.</p>'}

  ${upcomingHtml}

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="margin:30px 0 0 0;background-color:${CREAM};border-radius:10px;">
    <tr><td align="center" style="padding:24px;">
      <p style="margin:0 0 6px 0;font-family:Georgia,serif;font-size:18px;color:${FOREST};">
        Die komplette Ausgabe als PDF</p>
      <p style="margin:0 0 14px 0;font-size:13px;color:#57534e;">
        A4 in Vollfarbe &middot; ${newsletter.pdf_pages || 0} Seiten &middot; auch im Anhang dieser E-Mail</p>
      ${button('PDF ansehen', downloadUrl, AMBER)}
    </td></tr>
  </table>
</td></tr>` +
    footer(unsubscribeUrl);

  return shell(
    inner,
    `${newsletter.issue_title || ''} — ${events.length} Events und ${blogs.length} Blogbeiträge`
  );
}

export async function sendMail(
  to: string,
  subject: string,
  html: string,
  pdfPath?: string,
  pdfName = 'bvm-newsletter.pdf'
): Promise<[boolean, string]> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return [false, 'RESEND_API_KEY ist nicht gesetzt.'];
  }

  try {
    const resend = new Resend(apiKey);
    const attachments =
      pdfPath && fs.existsSync(pdfPath)
        ? [{ filename: pdfName, content: fs.readFileSync(pdfPath) }]
        : undefined;

    const { data, error } = await resend.emails.send({
      from: sender(),
      to: [to],
      subject,
      html,
      attachments,
    });
    if (error) {
      return [false, error.message || String(error)];
    }
    return [true, data?.id || ''];
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Resend send to ${to} failed: ${message}`);
    return [false, message];
  }
}
