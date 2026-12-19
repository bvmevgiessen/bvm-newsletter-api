import type { NewsletterItem } from '../models/newsletter.js';

const DEFAULT_SOURCE_BASE =
  process.env.NEWSLETTER_SOURCE_BASE?.trim() ||
  'https://raw.githubusercontent.com/bvmevgiessen/bvm-ev-web/main';

const CANDIDATES: Record<'events' | 'blogs', string[]> = {
  events: ['src/data/events.json', 'data/events.json', 'public/data/events.json'],
  blogs: ['src/data/blogs.json', 'data/blogs.json', 'src/data/blog.json'],
};

const FALLBACK_IMAGES: Array<[string[], string]> = [
  [
    ['iftar', 'fasten', 'ramadan', 'dinner', 'essen', 'kulinar'],
    'https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&q=80&w=1200',
  ],
  [
    ['dialog', 'gespräch', 'diskussion', 'forum', 'podium'],
    'https://images.unsplash.com/photo-1573497701240-345a300b8d36?auto=format&fit=crop&q=80&w=1200',
  ],
  [
    ['workshop', 'bildung', 'seminar', 'schul', 'lern', 'projekt'],
    'https://images.unsplash.com/photo-1568992688065-536aad8a12f6?auto=format&fit=crop&q=80&w=1200',
  ],
  [
    ['fest', 'kultur', 'musik', 'konzert', 'feier'],
    'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&q=80&w=1200',
  ],
  [
    ['sport', 'wander', 'ausflug', 'natur', 'garten'],
    'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?auto=format&fit=crop&q=80&w=1200',
  ],
  [
    ['integration', 'gesellschaft', 'engagement', 'ehrenamt', 'nachbar'],
    'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?auto=format&fit=crop&q=80&w=1200',
  ],
];

const GENERIC_FALLBACK =
  'https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&q=80&w=1200';

export function pickFallbackImage(...texts: string[]): string {
  const haystack = texts.filter(Boolean).join(' ').toLowerCase();
  for (const [keywords, url] of FALLBACK_IMAGES) {
    if (keywords.some((k) => haystack.includes(k))) {
      return url;
    }
  }
  return GENERIC_FALLBACK;
}

export function parseDate(raw: unknown): Date | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const value = raw.trim().replace('Z', '');

  // DD.MM.YYYY
  const deMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  if (deMatch) {
    const [, dd, mm, yyyy] = deMatch;
    const d = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // YYYY-MM-DD[THH:MM[:SS]]
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(value);
  if (isoMatch) {
    const [, yyyy, mm, dd, hh = '0', min = '0', sec = '0'] = isoMatch;
    const d = new Date(
      Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(sec))
    );
    return Number.isNaN(d.getTime()) ? null : d;
  }

  return null;
}

async function fetchJsonList(base: string, paths: string[]): Promise<Record<string, unknown>[]> {
  const cleanBase = base.replace(/\/+$/, '');
  for (const relPath of paths) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const resp = await fetch(`${cleanBase}/${relPath}`, {
        signal: controller.signal,
        redirect: 'follow',
      });
      if (!resp.ok) continue;
      let data: unknown = await resp.json();
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        const obj = data as Record<string, unknown>;
        for (const key of ['items', 'events', 'blogs', 'posts', 'data']) {
          if (Array.isArray(obj[key])) {
            data = obj[key];
            break;
          }
        }
      }
      if (Array.isArray(data)) {
        return data.filter((d): d is Record<string, unknown> => Boolean(d) && typeof d === 'object');
      }
    } catch {
      continue;
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

export async function fetchRaw(
  sourceBase?: string | null
): Promise<[Record<string, unknown>[], Record<string, unknown>[], string]> {
  const base = (sourceBase?.trim() || process.env.NEWSLETTER_SOURCE_BASE?.trim() || DEFAULT_SOURCE_BASE)
    .replace(/\/+$/, '');
  const [events, blogs] = await Promise.all([
    fetchJsonList(base, CANDIDATES.events),
    fetchJsonList(base, CANDIDATES.blogs),
  ]);
  return [events, blogs, base];
}

function cleanList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((x) => String(x ?? '').trim()).filter(Boolean);
}

export function normaliseEvent(raw: Record<string, unknown>, index: number): NewsletterItem {
  const title = String(raw.title ?? 'Ohne Titel').trim() || 'Ohne Titel';
  const dateRaw = String(raw.date ?? '');
  const sourceId = String(raw.id ?? `event-${index}`);
  const image = String(raw.image ?? '').trim();
  const highlights = cleanList(raw.wasErwartetSie ?? raw.highlights);
  let tags = cleanList(raw.tags);
  const category = String(raw.category ?? '').trim();
  const stream = String(raw.stream ?? '').trim();
  if (tags.length === 0) {
    tags = [category, stream].filter(Boolean);
  }
  const summary = String(raw.description ?? raw.excerpt ?? '').trim();
  const fromFallback = !image;
  return {
    uid: `event-${sourceId}-${dateRaw.slice(0, 16) || index}`,
    source_id: sourceId,
    kind: 'event',
    title,
    date: dateRaw,
    category,
    stream,
    location: String(raw.location ?? '').trim(),
    summary,
    body: String(raw.content ?? '').trim(),
    highlights,
    tags,
    image: image || pickFallbackImage(title, category, stream, summary),
    image_from_fallback: fromFallback,
    author: '',
    partner_name: '',
    partner_url: '',
    audience: String(raw.fuerWen ?? '').trim(),
    in_window: false,
    upcoming: false,
  };
}

export function normaliseBlog(raw: Record<string, unknown>, index: number): NewsletterItem {
  const title = String(raw.title ?? 'Ohne Titel').trim() || 'Ohne Titel';
  const dateRaw = String(raw.date ?? raw.publishedAt ?? '');
  const sourceId = String(raw.id ?? `blog-${index}`);
  const image = String(raw.image ?? raw.featuredImage ?? '').trim();
  const excerpt = String(raw.excerpt ?? raw.summary ?? '').trim();
  const content = String(raw.content ?? '').trim();
  const category = String(raw.category ?? '').trim();
  const rawTags = cleanList(raw.tags);
  const tags = rawTags.length > 0 ? rawTags : category ? [category] : [];

  const highlights: string[] = [];
  for (const chunk of content.replace(/\n/g, ' ').split('. ')) {
    const cleaned = chunk.trim().replace(/\.+$/, '');
    if (cleaned.length > 30) {
      highlights.push(`${cleaned}.`);
    }
    if (highlights.length === 3) break;
  }

  const fromFallback = !image;
  return {
    uid: `blog-${sourceId}-${dateRaw.slice(0, 16) || index}`,
    source_id: sourceId,
    kind: 'blog',
    title,
    date: dateRaw,
    category,
    stream: '',
    location: '',
    summary: excerpt || content.slice(0, 220),
    body: content,
    highlights,
    tags,
    image: image || pickFallbackImage(title, category, excerpt, tags.join(' ')),
    image_from_fallback: fromFallback,
    author: String(raw.author ?? '').trim(),
    partner_name: String(raw.partnerName ?? '').trim(),
    partner_url: String(raw.partnerUrl ?? '').trim(),
    audience: '',
    in_window: false,
    upcoming: false,
  };
}

export interface InventoryResult {
  months: number;
  window_start: string;
  window_end: string;
  events: NewsletterItem[];
  blogs: NewsletterItem[];
  upcoming: NewsletterItem[];
  total_events: number;
  total_blogs: number;
  blogs_fallback_used: boolean;
}

export function buildInventory(
  rawEvents: Record<string, unknown>[],
  rawBlogs: Record<string, unknown>[],
  months: number,
  today: Date
): InventoryResult {
  const windowStart = new Date(today.getTime() - months * 30 * 24 * 60 * 60 * 1000);
  const seen = new Set<string>();

  type IndexedItem = { item: NewsletterItem; parsed: Date | null };

  const prepare = (
    items: Record<string, unknown>[],
    fn: (raw: Record<string, unknown>, idx: number) => NewsletterItem
  ): IndexedItem[] => {
    const out: IndexedItem[] = [];
    items.forEach((raw, i) => {
      const item = fn(raw, i);
      if (seen.has(item.uid)) return;
      seen.add(item.uid);
      const parsed = parseDate(item.date);
      item.in_window = Boolean(
        parsed && parsed.getTime() >= windowStart.getTime() && parsed.getTime() <= today.getTime()
      );
      item.upcoming = Boolean(parsed && parsed.getTime() > today.getTime());
      out.push({ item, parsed });
    });
    return out;
  };

  const events = prepare(rawEvents, normaliseEvent);
  const blogs = prepare(rawBlogs, normaliseBlog);

  const chrono = (items: IndexedItem[], reverse = false): IndexedItem[] =>
    [...items].sort((a, b) => {
      const ta = a.parsed ? a.parsed.getTime() : Number.NEGATIVE_INFINITY;
      const tb = b.parsed ? b.parsed.getTime() : Number.NEGATIVE_INFINITY;
      return reverse ? tb - ta : ta - tb;
    });

  const windowEvents = chrono(events.filter((e) => e.item.in_window));
  let windowBlogs = chrono(blogs.filter((b) => b.item.in_window));
  let blogsFallbackUsed = false;

  if (windowBlogs.length === 0 && blogs.length > 0) {
    blogsFallbackUsed = true;
    const published = blogs.filter((b) => !b.item.upcoming);
    const pool = published.length > 0 ? published : blogs;
    windowBlogs = chrono(chrono(pool, true).slice(0, 3));
  }

  const upcoming = chrono(events.filter((e) => e.item.upcoming)).slice(0, 4);

  return {
    months,
    window_start: windowStart.toISOString().slice(0, 10),
    window_end: today.toISOString().slice(0, 10),
    events: windowEvents.map((e) => e.item),
    blogs: windowBlogs.map((b) => b.item),
    upcoming: upcoming.map((u) => u.item),
    total_events: events.length,
    total_blogs: blogs.length,
    blogs_fallback_used: blogsFallbackUsed,
  };
}
