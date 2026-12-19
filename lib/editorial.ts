import type { EditorialSource, NewsletterItem } from '../models/newsletter.js';

export function fallbackEditorial(
  events: NewsletterItem[],
  blogs: NewsletterItem[],
  period: string
): string {
  const titles = events.slice(0, 3).map((e) => e.title);
  const joined = titles.length > 0 ? titles.join(', ') : 'unseren Begegnungen';
  return (
    `Liebe Leserinnen und Leser, was für ein Vierteljahr! Zwischen ${period} haben wir ` +
    `${events.length} Veranstaltungen und ${blogs.length} Blogbeiträge miteinander erlebt – ` +
    `unter anderem ${joined}. Jedes Treffen war eine Einladung: Setz dich dazu, erzähl uns ` +
    'deine Geschichte, iss mit uns, denk mit uns.\n\n' +
    'Genau das macht BVM e.V. aus. Vielfalt ist bei uns kein Programmpunkt, sondern der ' +
    'Alltag – herzlich, neugierig und offen für alle. Blättere weiter und erlebe diese ' +
    'Monate noch einmal mit uns. Wir freuen uns auf alles, was als Nächstes kommt.'
  );
}

/**
 * Generates the German 'Editorial der Redaktion'.
 *
 * The original Python backend depended on the proprietary `emergentintegrations` package
 * (hosted on a private extra-index URL) and `EMERGENT_LLM_KEY`. That package has no
 * Node.js equivalent, so this migrated port degrades cleanly to the original editorial
 * template fallback (preserving the exact behavior documented in requirements.txt).
 */
export async function generateEditorial(
  events: NewsletterItem[],
  blogs: NewsletterItem[],
  _upcoming: NewsletterItem[],
  period: string,
  _toneHint = ''
): Promise<[string, EditorialSource]> {
  return [fallbackEditorial(events, blogs, period), 'fallback'];
}
