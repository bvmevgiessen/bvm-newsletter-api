import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { db } from '../lib/db.js';
import { fallbackEditorial, generateEditorial } from '../lib/editorial.js';
import { DESIGN_NOTES, MONTHS_DE, buildPdf } from '../lib/pdf_builder.js';
import { fetchRaw, buildInventory, type InventoryResult } from '../lib/sources.js';
import {
  BuildRequestSchema,
  EditorialRequestSchema,
  type Inventory,
  type Newsletter,
} from '../models/newsletter.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PDF_DIR = path.join(path.dirname(__dirname), 'generated');
export const PDF_PATH = path.join(PDF_DIR, 'bvm-newsletter-latest.pdf');
const CURRENT_ID = 'current';

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function periodLabel(start: string, end: string): string {
  const s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(start);
  const e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(end);
  if (!s || !e) return `${start} – ${end}`;
  const sy = Number(s[1]);
  const sm = Number(s[2]) - 1;
  const ey = Number(e[1]);
  const em = Number(e[2]) - 1;
  if (sm < 0 || sm > 11 || em < 0 || em > 11) return `${start} – ${end}`;
  if (sy === ey) {
    return `${MONTHS_DE[sm]} – ${MONTHS_DE[em]} ${ey}`;
  }
  return `${MONTHS_DE[sm]} ${sy} – ${MONTHS_DE[em]} ${ey}`;
}

function issueTitle(inv: InventoryResult): string {
  const tags: string[] = [];
  for (const item of [...inv.events, ...inv.blogs]) {
    for (const t of item.tags || []) {
      if (t) tags.push(t);
    }
  }
  const lowered = tags.join(' ').toLowerCase();
  if (lowered.includes('dialog')) return 'Vielfalt verbindet';
  if (lowered.includes('kultur')) return 'Gemeinsam Kultur leben';
  return 'Miteinander in Mittelhessen';
}

function teaserIntro(upcomingCount: number): string {
  if (upcomingCount === 0) {
    return (
      'Die nächsten Termine planen wir gerade mit Herzblut – schau bald wieder ' +
      'auf unserer Website vorbei, wir freuen uns auf dich!'
    );
  }
  return (
    `Es bleibt lebendig: ${upcomingCount} neue Begegnungen stehen schon in unserem ` +
    'Kalender. Merk dir die Termine vor, bring gute Laune mit – und am besten ' +
    'jemanden, der uns noch nicht kennt.'
  );
}

function clampMonths(raw: unknown, fallback = 3): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(Math.trunc(n), 24));
}

async function assemble(
  months: number,
  sourceBase: string | null | undefined,
  useAi: boolean
): Promise<Newsletter> {
  const [rawEvents, rawBlogs, base] = await fetchRaw(sourceBase);
  if (rawEvents.length === 0 && rawBlogs.length === 0) {
    throw new HttpError(
      502,
      'Die Datenquellen (events.json / blogs.json) konnten nicht geladen werden.'
    );
  }

  const now = new Date();
  const inv = buildInventory(rawEvents, rawBlogs, months, now);
  const period = periodLabel(inv.window_start, inv.window_end);

  const [editorial, editorialSource] = useAi
    ? await generateEditorial(inv.events, inv.blogs, inv.upcoming, period)
    : [fallbackEditorial(inv.events, inv.blogs, period), 'fallback' as const];

  const doc: Newsletter = {
    id: CURRENT_ID,
    issue_title: issueTitle(inv),
    issue_period: period,
    months,
    window_start: inv.window_start,
    window_end: inv.window_end,
    generated_at: now.toISOString(),
    source_base: base,
    editorial,
    editorial_source: editorialSource,
    events: inv.events,
    blogs: inv.blogs,
    upcoming: inv.upcoming,
    teaser_intro: teaserIntro(inv.upcoming.length),
    design_notes: DESIGN_NOTES,
    blogs_fallback_used: inv.blogs_fallback_used,
    pdf_ready: false,
    pdf_pages: 0,
    pdf_bytes: 0,
  };

  const [pages, size] = await buildPdf(doc, PDF_PATH);
  doc.pdf_ready = true;
  doc.pdf_pages = pages;
  doc.pdf_bytes = size;
  await db.replaceNewsletter(doc);
  return doc;
}

export const newsletterRouter = Router();

newsletterRouter.post('/build', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = BuildRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ detail: parsed.error.issues });
      return;
    }
    const months = clampMonths(parsed.data.months, 3);
    const newsletter = await assemble(
      months,
      parsed.data.source_base,
      parsed.data.use_ai_editorial
    );
    res.json(newsletter);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ detail: err.message });
      return;
    }
    next(err);
  }
});

newsletterRouter.get('/current', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const months = clampMonths(req.query.months, 3);
    const existing = await db.getNewsletter(CURRENT_ID);
    if (existing && fs.existsSync(PDF_PATH)) {
      res.json(existing);
      return;
    }
    const newsletter = await assemble(months, null, true);
    res.json(newsletter);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ detail: err.message });
      return;
    }
    next(err);
  }
});

newsletterRouter.get('/inventory', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const months = clampMonths(req.query.months, 3);
    const sourceBase =
      typeof req.query.source_base === 'string' ? req.query.source_base : undefined;
    const [rawEvents, rawBlogs, base] = await fetchRaw(sourceBase);
    if (rawEvents.length === 0 && rawBlogs.length === 0) {
      res.status(502).json({ detail: 'Datenquellen nicht erreichbar.' });
      return;
    }
    const now = new Date();
    const inv = buildInventory(rawEvents, rawBlogs, months, now);
    const result: Inventory = {
      months,
      window_start: inv.window_start,
      window_end: inv.window_end,
      generated_at: now.toISOString(),
      source_base: base,
      events: inv.events,
      blogs: inv.blogs,
      upcoming: inv.upcoming,
      total_events: inv.total_events,
      total_blogs: inv.total_blogs,
      blogs_fallback_used: inv.blogs_fallback_used,
    };
    res.json(result);
  } catch (err) {
    next(err);
  }
});

newsletterRouter.post('/editorial', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = EditorialRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ detail: parsed.error.issues });
      return;
    }
    const doc = await db.getNewsletter(CURRENT_ID);
    if (!doc) {
      res.status(404).json({ detail: 'Noch keine Ausgabe erstellt.' });
      return;
    }
    const [editorial, editorialSource] = await generateEditorial(
      doc.events,
      doc.blogs,
      doc.upcoming,
      doc.issue_period,
      parsed.data.tone_hint
    );
    doc.editorial = editorial;
    doc.editorial_source = editorialSource;
    doc.generated_at = new Date().toISOString();
    const [pages, size] = await buildPdf(doc, PDF_PATH);
    doc.pdf_ready = true;
    doc.pdf_pages = pages;
    doc.pdf_bytes = size;
    await db.replaceNewsletter(doc);
    res.json({
      editorial,
      editorial_source: editorialSource,
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

newsletterRouter.get('/download', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    if (!fs.existsSync(PDF_PATH)) {
      await assemble(3, null, true);
    }
    if (!fs.existsSync(PDF_PATH)) {
      res.status(404).json({ detail: 'PDF nicht verfügbar.' });
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="bvm-newsletter-aktuell.pdf"');
    res.sendFile(PDF_PATH);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ detail: err.message });
      return;
    }
    next(err);
  }
});
