import { z } from 'zod';

export type NewsletterItemKind = 'event' | 'blog';
export type EditorialSource = 'ai' | 'fallback';

export interface NewsletterItem {
  uid: string;
  source_id: string;
  kind: NewsletterItemKind;
  title: string;
  date: string;
  category: string;
  stream: string;
  location: string;
  summary: string;
  body: string;
  highlights: string[];
  tags: string[];
  image: string;
  image_from_fallback: boolean;
  author: string;
  partner_name: string;
  partner_url: string;
  audience: string;
  in_window: boolean;
  upcoming: boolean;
}

export interface Inventory {
  months: number;
  window_start: string;
  window_end: string;
  generated_at: string;
  source_base: string;
  events: NewsletterItem[];
  blogs: NewsletterItem[];
  upcoming: NewsletterItem[];
  total_events: number;
  total_blogs: number;
  blogs_fallback_used: boolean;
}

export interface Newsletter {
  id: string;
  issue_title: string;
  issue_period: string;
  months: number;
  window_start: string;
  window_end: string;
  generated_at: string;
  source_base: string;
  editorial: string;
  editorial_source: EditorialSource;
  events: NewsletterItem[];
  blogs: NewsletterItem[];
  upcoming: NewsletterItem[];
  teaser_intro: string;
  design_notes: string[];
  pdf_ready: boolean;
  pdf_pages: number;
  pdf_bytes: number;
  blogs_fallback_used: boolean;
}

export const BuildRequestSchema = z.object({
  months: z.number().int().optional().default(3),
  source_base: z.string().nullable().optional(),
  use_ai_editorial: z.boolean().optional().default(true),
});

export type BuildRequest = z.infer<typeof BuildRequestSchema>;

export const EditorialRequestSchema = z.object({
  tone_hint: z.string().optional().default(''),
});

export type EditorialRequest = z.infer<typeof EditorialRequestSchema>;

export interface EditorialResponse {
  editorial: string;
  editorial_source: EditorialSource;
  generated_at: string;
}
