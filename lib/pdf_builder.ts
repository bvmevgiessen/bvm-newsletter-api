import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import type { Newsletter, NewsletterItem } from '../models/newsletter.js';

const TERRACOTTA = '#C0431D';
const FOREST = '#1E3D34';
const AMBER = '#D97706';
const CREAM = '#FAF8F5';
const CHARCOAL = '#1C1B1F';
const MUTED = '#57534E';
const BORDER = '#E7E5E4';
const EDITORIAL_BG = '#FFF8F0';
const EDITORIAL_BORDER = '#F1D9C4';
const TAG_BG = '#EAF1EC';
const TAG_BORDER = '#CFE0D4';

const MM = 72 / 25.4;
const PAGE_W = 595.28; // A4 width in pt
const PAGE_H = 841.89; // A4 height in pt
const MARGIN = 15 * MM;
const CONTENT_W = PAGE_W - 2 * MARGIN;

export const MONTHS_DE = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

export const DESIGN_NOTES = [
  'Cover: Terrakotta-Vollfläche mit tiefgrünem Diagonalband und Safran-Kreisen – ' +
    'farbenfroh, modern, ohne Stockfoto-Beliebigkeit.',
  'Palette: Terrakotta #C0431D (Akzente), Waldgrün #1E3D34 (Tiefe), Safran #D97706 ' +
    '(Highlights) auf warmem Creme #FAF8F5.',
  'Typografie: Serif (Lora-Anmutung) für Titel und Editorial, klare Sans für Metadaten ' +
    'und Fließtext – ruhige Hierarchie, gute Lesbarkeit.',
  'Sektionen: nummerierte Farbmarken (01–04) mit farbiger Unterlinie als Divider; ' +
    'jede Karte hat einen farbigen Randbalken.',
  'Karten: 44 mm Bild links (mittig beschnitten), rechts Datum/Ort, Titel, Kurztext, ' +
    'Highlight-Punkte und Tag-Pillen in Grün.',
  'Editorial: eigenes cremefarbenes Panel mit Anführungszeichen-Ornament, Safran-Kante ' +
    'und handschriftlich anmutender Signatur.',
  'Fuß: waldgrüner Footer-Block mit Kontakt, Website und Mitmach-Links; laufender ' +
    'Kopf/Fuß mit dreifarbigem Farbstreifen.',
];

export function deDate(raw: string): string {
  if (!raw) return '';
  const cleaned = raw.replace('Z', '').slice(0, 19);
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(cleaned);
  if (match) {
    const [, yyyy, mm, dd, hh, min] = match;
    const monthIdx = Number(mm) - 1;
    if (monthIdx >= 0 && monthIdx < 12) {
      let stamp = `${Number(dd)}. ${MONTHS_DE[monthIdx]} ${yyyy}`;
      if (hh !== undefined && min !== undefined && (Number(hh) > 0 || Number(min) > 0)) {
        stamp += `, ${hh}:${min} Uhr`;
      }
      return stamp;
    }
  }
  return raw.slice(0, 10);
}

async function loadImages(items: NewsletterItem[]): Promise<Map<string, Buffer>> {
  const urls = Array.from(new Set(items.map((i) => i.image).filter(Boolean)));
  const out = new Map<string, Buffer>();
  await Promise.all(
    urls.map(async (url) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12_000);
      try {
        const resp = await fetch(url, { signal: controller.signal, redirect: 'follow' });
        if (!resp.ok) return;
        const ctype = (resp.headers.get('content-type') || '').toLowerCase();
        if (!ctype.includes('image/jpeg') && !ctype.includes('image/png') && !ctype.includes('image/jpg')) {
          return;
        }
        const buf = Buffer.from(await resp.arrayBuffer());
        if (buf.length > 0) {
          out.set(url, buf);
        }
      } catch {
        // Ignore broken remote images so PDF generation never fails.
      } finally {
        clearTimeout(timer);
      }
    })
  );
  return out;
}

function drawCoverBackground(doc: PDFKit.PDFDocument): void {
  doc.save();
  doc.rect(0, 0, PAGE_W, PAGE_H).fill(TERRACOTTA);

  // Deep forest diagonal band (lower third)
  doc.fillColor(FOREST);
  doc
    .moveTo(0, PAGE_H * 0.66)
    .lineTo(PAGE_W, PAGE_H * 0.54)
    .lineTo(PAGE_W, PAGE_H)
    .lineTo(0, PAGE_H)
    .closePath()
    .fill();

  // Accent circles
  doc.circle(PAGE_W * 0.86, PAGE_H * 0.1, 26 * MM).fill(AMBER);
  doc.circle(PAGE_W * 0.12, PAGE_H * 0.8, 18 * MM).fill('#E9764A');
  doc.circle(PAGE_W * 0.93, PAGE_H * 0.87, 10 * MM).fill(CREAM);
  doc.restore();
}

function drawInnerChrome(doc: PDFKit.PDFDocument, innerPageNum: number): void {
  doc.save();
  // Cream background
  doc.rect(0, 0, PAGE_W, PAGE_H).fill(CREAM);

  // Top tri-color rule
  doc.rect(0, 6 * MM - 3, PAGE_W / 3, 3).fill(TERRACOTTA);
  doc.rect(PAGE_W / 3, 6 * MM - 3, PAGE_W / 3, 3).fill(AMBER);
  doc.rect((2 * PAGE_W) / 3, 6 * MM - 3, PAGE_W / 3, 3).fill(FOREST);

  // Header labels
  doc.font('Helvetica-Bold').fontSize(7.6).fillColor(MUTED);
  doc.text('BVM e.V. — QUARTALS-NEWSLETTER', MARGIN, 9 * MM, {
    width: CONTENT_W / 2,
    lineBreak: false,
  });
  doc.text('bvm-ev.de', MARGIN + CONTENT_W / 2, 9 * MM, {
    width: CONTENT_W / 2,
    align: 'right',
    lineBreak: false,
  });

  // Footer labels
  doc.font('Helvetica').fontSize(7.4).fillColor(MUTED);
  doc.text('giessen@bvm-ev.de  ·  wetzlar@bvm-ev.de', MARGIN, PAGE_H - 12 * MM, {
    width: CONTENT_W * 0.65,
    lineBreak: false,
  });
  doc.font('Helvetica-Bold').fontSize(8.4).fillColor(TERRACOTTA);
  doc.text(`Seite ${innerPageNum}`, MARGIN + CONTENT_W / 2, PAGE_H - 12 * MM, {
    width: CONTENT_W / 2,
    align: 'right',
    lineBreak: false,
  });
  doc.restore();
}

function drawSectionHeader(
  doc: PDFKit.PDFDocument,
  y: number,
  number: string,
  title: string,
  subtitle: string,
  accent: string
): number {
  const boxSize = 14 * MM;
  const headerH = Math.max(boxSize, subtitle ? 16 * MM : 12 * MM);

  doc.save();
  doc.rect(MARGIN, y, boxSize, headerH).fill(accent);
  doc
    .font('Times-Bold')
    .fontSize(18)
    .fillColor('#FFFFFF')
    .text(number, MARGIN, y + headerH / 2 - 9, { width: boxSize, align: 'center' });

  const textX = MARGIN + boxSize + 8;
  const textW = CONTENT_W - boxSize - 8;
  doc.font('Times-Bold').fontSize(21).fillColor(FOREST).text(title, textX, y + 2, { width: textW });
  if (subtitle) {
    doc
      .font('Helvetica')
      .fontSize(8.8)
      .fillColor(MUTED)
      .text(subtitle, textX, y + 26, { width: textW });
  }
  doc
    .moveTo(MARGIN + boxSize, y + headerH)
    .lineTo(MARGIN + CONTENT_W, y + headerH)
    .lineWidth(1.6)
    .strokeColor(accent)
    .stroke();
  doc.restore();

  return y + headerH + 5 * MM;
}

function drawEntryCard(
  doc: PDFKit.PDFDocument,
  item: NewsletterItem,
  images: Map<string, Buffer>,
  accent: string,
  state: { y: number; innerPage: number },
  startNewPage: () => void
): void {
  const imgBuf = images.get(item.image);
  const imgW = 44 * MM;
  const imgH = 32 * MM;
  const pad = 7;
  const rightX = imgBuf ? MARGIN + pad + imgW + 8 : MARGIN + pad;
  const rightW = imgBuf ? CONTENT_W - pad * 2 - imgW - 8 : CONTENT_W - pad * 2;

  const kickerParts = [deDate(item.date)];
  if (item.location) kickerParts.push(item.location);
  if (item.partner_name) kickerParts.push(item.partner_name);
  else if (item.author) kickerParts.push(item.author);
  const kicker = kickerParts.filter(Boolean).join('  •  ');
  const summary = (item.summary || '').slice(0, 400);
  const highlights = (item.highlights || []).slice(0, 4);
  const tags = (item.tags || []).filter(Boolean).slice(0, 4);

  // Measure height
  let textH = 0;
  doc.font('Helvetica-Bold').fontSize(8.5);
  textH += doc.heightOfString(kicker, { width: rightW }) + 3;
  doc.font('Times-Bold').fontSize(14);
  textH += doc.heightOfString(item.title, { width: rightW }) + 4;
  if (summary) {
    doc.font('Helvetica').fontSize(9.4);
    textH += doc.heightOfString(summary, { width: rightW, lineGap: 2 }) + 4;
  }
  if (highlights.length > 0) {
    doc.font('Helvetica').fontSize(8.8);
    for (const h of highlights) {
      textH += doc.heightOfString(`▪ ${h}`, { width: rightW - 4, lineGap: 1.5 }) + 2;
    }
    textH += 2;
  }
  if (tags.length > 0) {
    textH += 18;
  }
  if (item.audience) {
    doc.font('Helvetica-Oblique').fontSize(8.6);
    textH += doc.heightOfString(item.audience, { width: rightW }) + 3;
  }

  const cardH = Math.max(imgBuf ? imgH : 0, textH) + pad * 2;
  const maxY = PAGE_H - 18 * MM;

  if (state.y + cardH > maxY && state.y > 26 * MM) {
    startNewPage();
  }

  const topY = state.y;
  doc.save();
  doc.rect(MARGIN, topY, CONTENT_W, cardH).fill('#FFFFFF');
  doc.rect(MARGIN, topY, CONTENT_W, cardH).lineWidth(0.6).strokeColor(BORDER).stroke();
  doc.rect(MARGIN, topY, 2.4, cardH).fill(accent);

  if (imgBuf) {
    try {
      doc.image(imgBuf, MARGIN + pad, topY + pad, {
        fit: [imgW, imgH],
        align: 'center',
        valign: 'center',
      });
    } catch {
      doc.rect(MARGIN + pad, topY + pad, imgW, imgH).fill('#EAE6E1');
    }
  }

  let cy = topY + pad;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(TERRACOTTA);
  doc.text(kicker, rightX, cy, { width: rightW });
  cy += doc.heightOfString(kicker, { width: rightW }) + 3;

  doc.font('Times-Bold').fontSize(14).fillColor(CHARCOAL);
  doc.text(item.title, rightX, cy, { width: rightW });
  cy += doc.heightOfString(item.title, { width: rightW }) + 4;

  if (summary) {
    doc.font('Helvetica').fontSize(9.4).fillColor(CHARCOAL);
    doc.text(summary, rightX, cy, { width: rightW, lineGap: 2 });
    cy += doc.heightOfString(summary, { width: rightW, lineGap: 2 }) + 4;
  }

  if (highlights.length > 0) {
    doc.font('Helvetica').fontSize(8.8).fillColor(CHARCOAL);
    for (const h of highlights) {
      const line = `▪ ${h}`;
      doc.text(line, rightX + 2, cy, { width: rightW - 4, lineGap: 1.5 });
      cy += doc.heightOfString(line, { width: rightW - 4, lineGap: 1.5 }) + 2;
    }
    cy += 2;
  }

  if (tags.length > 0) {
    let tx = rightX;
    doc.font('Helvetica-Bold').fontSize(7.2);
    for (const tag of tags) {
      const label = tag.toUpperCase();
      const tw = doc.widthOfString(label) + 10;
      if (tx + tw > rightX + rightW) break;
      doc.rect(tx, cy, tw, 13).fillAndStroke(TAG_BG, TAG_BORDER);
      doc.fillColor(FOREST).text(label, tx + 5, cy + 3, { lineBreak: false });
      tx += tw + 4;
    }
    cy += 18;
  }

  if (item.audience) {
    doc.font('Helvetica-Oblique').fontSize(8.6).fillColor(MUTED);
    doc.text(item.audience, rightX, cy, { width: rightW });
  }
  doc.restore();

  state.y = topY + cardH + 5.5 * MM;
}

function drawFooterBlock(doc: PDFKit.PDFDocument, y: number): number {
  const colWidths = [CONTENT_W * 0.27, CONTENT_W * 0.355, CONTENT_W * 0.375];
  const h = 84;
  doc.save();
  doc.rect(MARGIN, y, CONTENT_W, h).fill(FOREST);

  const cols: Array<[string, string]> = [
    [
      'BVM e.V.',
      'Bildung und Verständigung\nMittelhessen e.V. (BVM e.V.)\nbvm-ev.de\nGießen & Wetzlar, Hessen',
    ],
    [
      'Standorte & Verwaltung',
      'Gießen: giessen@bvm-ev.de\nWetzlar: wetzlar@bvm-ev.de\nVorstand: vorstand@bvm-ev.de\nBuchhaltung: buchhaltung@bvm-ev.de',
    ],
    [
      'Unsere Plattformen',
      'Dialog GI: dialog.giessen@bvm-ev.de\nDialog WZ: dialog.wetzlar@bvm-ev.de\nIntegration: integration@bvm-ev.de\nJugend: jugend@bvm-ev.de',
    ],
  ];

  let curX = MARGIN;
  cols.forEach(([head, body], idx) => {
    const colW = colWidths[idx];
    const x = curX + 9;
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#FFFFFF').text(head, x, y + 11, {
      width: colW - 14,
      lineBreak: false,
    });
    doc
      .font('Helvetica')
      .fontSize(7.6)
      .fillColor('#CFE3D8')
      .text(body, x, y + 26, { width: colW - 12, lineGap: 3 });
    curX += colW;
  });
  doc.restore();
  return y + h;
}

/**
 * Renders the newsletter to an A4 PDF at `outPath`. Returns `[pages, bytes]`.
 */
export async function buildPdf(
  newsletter: Newsletter,
  outPath: string
): Promise<[number, number]> {
  const events = newsletter.events || [];
  const blogs = newsletter.blogs || [];
  const upcoming = newsletter.upcoming || [];
  const images = await loadImages([...events, ...blogs, ...upcoming]);

  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    info: {
      Title: newsletter.issue_title || 'BVM Newsletter',
      Author: 'Bildung und Verständigung Mittelhessen e.V. (BVM e.V.)',
      Subject: 'Quartals-Newsletter',
    },
  });

  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  let totalPages = 1;
  const state = { y: 18 * MM, innerPage: 0 };

  const startNewPage = () => {
    doc.addPage({ size: 'A4', margin: 0 });
    totalPages += 1;
    state.innerPage += 1;
    drawInnerChrome(doc, state.innerPage);
    state.y = 18 * MM;
  };

  // --- 1. Cover -------------------------------------------------------------
  drawCoverBackground(doc);
  let coverY = PAGE_H * 0.25;
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#FFFFFF')
    .text('BVM e.V.   •   QUARTALS-NEWSLETTER', MARGIN, coverY, {
      width: CONTENT_W,
      align: 'center',
    });
  coverY += 32;
  doc
    .font('Times-Bold')
    .fontSize(38)
    .fillColor('#FFFFFF')
    .text(newsletter.issue_title || 'Newsletter', MARGIN, coverY, {
      width: CONTENT_W,
      align: 'center',
    });
  coverY += doc.heightOfString(newsletter.issue_title || 'Newsletter', { width: CONTENT_W }) + 18;
  doc
    .font('Times-Italic')
    .fontSize(15)
    .fillColor('#FDE7D9')
    .text(newsletter.issue_period || '', MARGIN, coverY, {
      width: CONTENT_W,
      align: 'center',
    });
  coverY += 42;
  doc
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor('#FFFFFF')
    .text(
      `${events.length} Events   |   ${blogs.length} Blogbeiträge   |   ${upcoming.length} Vorschau`,
      MARGIN,
      coverY,
      { width: CONTENT_W, align: 'center' }
    );
  coverY += 36;
  doc
    .font('Times-Italic')
    .fontSize(10.5)
    .fillColor('#FDE7D9')
    .text(
      'Editorial der Redaktion  ·  Rückblick Events  ·  Stimmen aus dem Blog  ·  Was kommt als Nächstes',
      MARGIN,
      coverY,
      { width: CONTENT_W, align: 'center' }
    );

  // --- 2. Editorial der Redaktion ------------------------------------------
  startNewPage();
  state.y = drawSectionHeader(
    doc,
    state.y,
    '01',
    'Editorial der Redaktion',
    'Ein Gruß aus dem Vereinsherzen',
    TERRACOTTA
  );

  const paras = (newsletter.editorial || '')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

  doc.font('Times-Roman').fontSize(11);
  let edH = 38;
  for (const p of paras) {
    edH += doc.heightOfString(p, { width: CONTENT_W - 24, lineGap: 4 }) + 10;
  }
  doc.save();
  doc.rect(MARGIN, state.y, CONTENT_W, edH).fill(EDITORIAL_BG);
  doc.rect(MARGIN, state.y, CONTENT_W, edH).lineWidth(0.7).strokeColor(EDITORIAL_BORDER).stroke();
  doc.rect(MARGIN, state.y, 3, edH).fill(AMBER);
  doc.font('Times-Bold').fontSize(30).fillColor(TERRACOTTA).text('“', MARGIN + 12, state.y + 6);
  let ey = state.y + 28;
  doc.font('Times-Roman').fontSize(11).fillColor(CHARCOAL);
  for (const p of paras) {
    doc.text(p, MARGIN + 12, ey, { width: CONTENT_W - 24, align: 'justify', lineGap: 4 });
    ey += doc.heightOfString(p, { width: CONTENT_W - 24, lineGap: 4 }) + 10;
  }
  doc.restore();
  state.y += edH + 10;
  doc
    .font('Times-Italic')
    .fontSize(10.5)
    .fillColor(TERRACOTTA)
    .text('Herzlich, Ihre Redaktion — BVM e.V.', MARGIN, state.y);
  state.y += 28;

  // --- 3. Events -----------------------------------------------------------
  state.y = drawSectionHeader(
    doc,
    state.y,
    '02',
    'Unsere Events',
    `Chronologisch: ${newsletter.issue_period}`,
    FOREST
  );
  if (events.length > 0) {
    for (const item of events) {
      drawEntryCard(doc, item, images, TERRACOTTA, state, startNewPage);
    }
  } else {
    doc
      .font('Helvetica')
      .fontSize(9.2)
      .fillColor(MUTED)
      .text('In diesem Zeitraum gab es keine Veranstaltungen.', MARGIN, state.y);
    state.y += 24;
  }

  // --- 4. Blogs ------------------------------------------------------------
  startNewPage();
  state.y = drawSectionHeader(
    doc,
    state.y,
    '03',
    'Stimmen aus dem Blog',
    'Beiträge unserer Partnervereine',
    AMBER
  );
  if (newsletter.blogs_fallback_used) {
    const note =
      'Im Berichtszeitraum sind keine neuen Blogbeiträge erschienen — wir zeigen die aktuellsten Beiträge unserer Partnervereine.';
    doc.font('Helvetica').fontSize(8.8).fillColor(MUTED).text(note, MARGIN, state.y, {
      width: CONTENT_W,
    });
    state.y += doc.heightOfString(note, { width: CONTENT_W }) + 10;
  }
  if (blogs.length > 0) {
    for (const item of blogs) {
      drawEntryCard(doc, item, images, AMBER, state, startNewPage);
    }
  } else {
    doc
      .font('Helvetica')
      .fontSize(9.2)
      .fillColor(MUTED)
      .text('Aktuell liegen keine Blogbeiträge vor.', MARGIN, state.y);
    state.y += 24;
  }

  // --- 5. Upcoming ---------------------------------------------------------
  const maxY = PAGE_H - 18 * MM;
  if (state.y + 180 > maxY) {
    startNewPage();
  }
  state.y = drawSectionHeader(
    doc,
    state.y,
    '04',
    'Was kommt als Nächstes?',
    'Termine zum Vormerken',
    TERRACOTTA
  );
  const intro = newsletter.teaser_intro || '';
  doc.font('Helvetica').fontSize(9.5).fillColor(CHARCOAL).text(intro, MARGIN, state.y, {
    width: CONTENT_W,
    lineGap: 2,
  });
  state.y += doc.heightOfString(intro, { width: CONTENT_W, lineGap: 2 }) + 12;

  if (upcoming.length > 0) {
    const c1 = 42 * MM;
    const c3 = 46 * MM;
    const c2 = CONTENT_W - c1 - c3;
    for (const u of upcoming) {
      const dText = deDate(u.date);
      doc.font('Times-Bold').fontSize(12);
      const tH = doc.heightOfString(u.title, { width: c2 - 14 });
      const rowH = Math.max(26, tH + 12);
      if (state.y + rowH > maxY) startNewPage();
      doc.save();
      doc.rect(MARGIN, state.y, CONTENT_W, rowH).fill('#FFFFFF');
      doc.rect(MARGIN, state.y, CONTENT_W, rowH).lineWidth(0.5).strokeColor(BORDER).stroke();
      doc.font('Helvetica-Bold').fontSize(8.6).fillColor(TERRACOTTA).text(dText, MARGIN + 7, state.y + 6, {
        width: c1 - 14,
      });
      doc.font('Times-Bold').fontSize(12).fillColor(CHARCOAL).text(u.title, MARGIN + c1 + 7, state.y + 6, {
        width: c2 - 14,
      });
      doc.font('Helvetica').fontSize(8.6).fillColor(MUTED).text(u.location || '', MARGIN + c1 + c2 + 7, state.y + 6, {
        width: c3 - 14,
      });
      doc.restore();
      state.y += rowH;
    }
  } else {
    doc
      .font('Helvetica')
      .fontSize(9.2)
      .fillColor(MUTED)
      .text('Neue Termine folgen in Kürze auf unserer Website.', MARGIN, state.y);
    state.y += 20;
  }

  state.y += 24;
  if (state.y + 88 > PAGE_H - 14 * MM) {
    startNewPage();
  }
  drawFooterBlock(doc, state.y);

  doc.end();
  const pdfBuffer = await done;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, pdfBuffer);
  return [totalPages, pdfBuffer.length];
}
