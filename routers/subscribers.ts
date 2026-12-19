import crypto from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { db } from '../lib/db.js';
import * as mailer from '../lib/mailer.js';
import type { Newsletter } from '../models/newsletter.js';
import {
  SendIssueRequestSchema,
  SubscribeRequestSchema,
  type Subscriber,
  type SubscriberRecord,
  type SubscriberStats,
} from '../models/subscriber.js';
import { PDF_PATH } from './newsletter.js';

function nowIso(): string {
  return new Date().toISOString();
}

function publicUrl(urlPath: string): string {
  const base = mailer.publicBase();
  return base ? `${base}${urlPath}` : urlPath;
}

function randomToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripSecrets(rec: SubscriberRecord): Subscriber {
  return {
    id: rec.id,
    email: rec.email,
    status: rec.status,
    created_at: rec.created_at,
    confirmed_at: rec.confirmed_at,
    last_sent_at: rec.last_sent_at,
    send_count: rec.send_count,
    source: rec.source,
  };
}

async function sendConfirmation(email: string, token: string): Promise<[boolean, string]> {
  const html = mailer.confirmationHtml(publicUrl(`/api/newsletter/confirm?token=${encodeURIComponent(token)}`));
  return mailer.sendMail(
    email,
    'Bitte bestätige deine Newsletter-Anmeldung — BVM e.V. Gießen',
    html
  );
}

async function deliverIssue(
  sub: { email: string; unsubscribe_token: string },
  issue: Newsletter,
  attachPdf = true
): Promise<[boolean, string]> {
  const html = mailer.issueHtml(
    issue,
    publicUrl(`/api/newsletter/unsubscribe?token=${encodeURIComponent(sub.unsubscribe_token || '')}`),
    publicUrl('/api/newsletter/download')
  );
  const [ok, err] = await mailer.sendMail(
    sub.email,
    `${issue.issue_title || 'Newsletter'} — Ausgabe ${issue.issue_period || ''}`,
    html,
    attachPdf ? PDF_PATH : undefined,
    'bvm-newsletter-aktuell.pdf'
  );
  if (ok) {
    await db.updateSubscriber(sub.email, { last_sent_at: nowIso() }, 1);
  }
  return [ok, err];
}

export const subscribersRouter = Router();

subscribersRouter.post('/subscribe', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = SubscribeRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ detail: parsed.error.issues });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db.findSubscriberByEmail(email);

    if (existing && existing.status === 'confirmed') {
      res.json({
        status: 'already_confirmed',
        message: 'Diese E-Mail-Adresse ist bereits für unseren Newsletter angemeldet.',
        mail_sent: false,
        mail_error: '',
      });
      return;
    }

    const token = existing?.confirm_token || randomToken();
    const record: SubscriberRecord = {
      id: existing?.id || crypto.randomUUID(),
      email,
      status: 'pending',
      created_at: existing?.created_at || nowIso(),
      confirmed_at: null,
      last_sent_at: existing?.last_sent_at || null,
      send_count: existing?.send_count || 0,
      source: parsed.data.source,
      confirm_token: token,
      unsubscribe_token: existing?.unsubscribe_token || randomToken(),
    };
    await db.replaceSubscriber(record);

    const [ok, err] = await sendConfirmation(email, token);
    res.json({
      status: existing ? 'resent' : 'pending',
      message: ok
        ? 'Fast fertig! Wir haben dir eine E-Mail geschickt — bitte bestätige dort deine Anmeldung, dann erhältst du direkt die aktuelle Ausgabe.'
        : 'Deine Anmeldung ist gespeichert. Der Bestätigungsversand ist derzeit nicht möglich — wir melden uns, sobald der Mailversand wieder läuft.',
      mail_sent: ok,
      mail_error: ok ? '' : err,
    });
  } catch (err) {
    next(err);
  }
});

subscribersRouter.get('/confirm', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const redirect = req.query.redirect !== 'false' && req.query.redirect !== '0';

    if (!token) {
      res.status(422).json({ detail: 'Query parameter "token" is required.' });
      return;
    }

    const sub = await db.findSubscriberByConfirmToken(token);
    if (!sub) {
      if (redirect) {
        res.redirect(303, publicUrl('/abo-bestaetigt?status=invalid'));
        return;
      }
      res.json({
        status: 'invalid',
        message: 'Dieser Bestätigungslink ist ungültig oder abgelaufen.',
        email: '',
        issue_sent: false,
      });
      return;
    }

    const already = sub.status === 'confirmed';
    if (!already) {
      await db.updateSubscriber(sub.email, { status: 'confirmed', confirmed_at: nowIso() });
    }

    let issueSent = false;
    const issue = await db.getNewsletter('current');
    if (issue && !already) {
      [issueSent] = await deliverIssue(sub, issue);
    }

    if (redirect) {
      const state = already ? 'already' : issueSent ? 'sent' : 'confirmed';
      res.redirect(
        303,
        publicUrl(`/abo-bestaetigt?status=${state}&email=${encodeURIComponent(sub.email)}`)
      );
      return;
    }
    res.json({
      status: already ? 'already_confirmed' : 'confirmed',
      message: already ? 'Dein Abo war bereits bestätigt.' : 'Danke! Dein Abo ist bestätigt.',
      email: sub.email,
      issue_sent: issueSent,
    });
  } catch (err) {
    next(err);
  }
});

subscribersRouter.get('/unsubscribe', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const redirect = req.query.redirect !== 'false' && req.query.redirect !== '0';

    if (!token) {
      res.status(422).json({ detail: 'Query parameter "token" is required.' });
      return;
    }

    const sub = await db.findSubscriberByUnsubscribeToken(token);
    if (!sub) {
      if (redirect) {
        res.redirect(303, publicUrl('/abo-bestaetigt?status=invalid'));
        return;
      }
      res.json({
        status: 'invalid',
        message: 'Dieser Abmeldelink ist ungültig.',
        email: '',
        issue_sent: false,
      });
      return;
    }

    await db.updateSubscriber(sub.email, { status: 'unsubscribed' });
    if (redirect) {
      res.redirect(
        303,
        publicUrl(`/abo-bestaetigt?status=unsubscribed&email=${encodeURIComponent(sub.email)}`)
      );
      return;
    }
    res.json({
      status: 'confirmed',
      message: 'Du wurdest abgemeldet.',
      email: sub.email,
      issue_sent: false,
    });
  } catch (err) {
    next(err);
  }
});

subscribersRouter.get(
  '/subscribers/stats',
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [confirmed, pending, unsubscribed, recentDocs] = await Promise.all([
        db.countSubscribersByStatus('confirmed'),
        db.countSubscribersByStatus('pending'),
        db.countSubscribersByStatus('unsubscribed'),
        db.listRecentSubscribers(8),
      ]);
      const stats: SubscriberStats = {
        confirmed,
        pending,
        unsubscribed,
        total: confirmed + pending + unsubscribed,
        mail_configured: mailer.mailConfigured(),
        sender: mailer.sender(),
        recent: recentDocs.map(stripSecrets),
      };
      res.json(stats);
    } catch (err) {
      next(err);
    }
  }
);

subscribersRouter.post('/send-issue', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = SendIssueRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ detail: parsed.error.issues });
      return;
    }

    const issue = await db.getNewsletter('current');
    if (!issue) {
      res.status(404).json({ detail: 'Es wurde noch keine Ausgabe erzeugt.' });
      return;
    }
    if (!mailer.mailConfigured()) {
      res.status(503).json({
        detail: 'RESEND_API_KEY ist nicht gesetzt — Mailversand ist noch nicht aktiv.',
      });
      return;
    }

    const targets = parsed.data.test_email
      ? [{ email: parsed.data.test_email.trim().toLowerCase(), unsubscribe_token: 'test' }]
      : await db.listConfirmedSubscribers(2000);

    let sent = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const target of targets) {
      const [ok, err] = await deliverIssue(target, issue, parsed.data.attach_pdf);
      if (ok) {
        sent += 1;
      } else {
        failed += 1;
        if (errors.length < 5) {
          errors.push(`${target.email}: ${err.slice(0, 140)}`);
        }
      }
      await sleep(600);
    }

    res.json({
      sent,
      failed,
      skipped: 0,
      test_mode: Boolean(parsed.data.test_email),
      issue_title: issue.issue_title || '',
      errors,
    });
  } catch (err) {
    next(err);
  }
});
