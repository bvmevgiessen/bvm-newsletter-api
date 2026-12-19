import { z } from 'zod';

export type SubscriberStatus = 'pending' | 'confirmed' | 'unsubscribed';

export interface SubscriberRecord {
  id: string;
  email: string;
  status: SubscriberStatus;
  created_at: string;
  confirmed_at: string | null;
  last_sent_at: string | null;
  send_count: number;
  source: string;
  confirm_token: string;
  unsubscribe_token: string;
}

export interface Subscriber {
  id: string;
  email: string;
  status: SubscriberStatus;
  created_at: string;
  confirmed_at: string | null;
  last_sent_at: string | null;
  send_count: number;
  source: string;
}

export const SubscribeRequestSchema = z.object({
  email: z.string().trim().email(),
  source: z.string().optional().default('website'),
});

export type SubscribeRequest = z.infer<typeof SubscribeRequestSchema>;

export interface SubscribeResponse {
  status: 'pending' | 'already_confirmed' | 'resent';
  message: string;
  mail_sent: boolean;
  mail_error: string;
}

export interface ConfirmResponse {
  status: 'confirmed' | 'already_confirmed' | 'invalid';
  message: string;
  email: string;
  issue_sent: boolean;
}

export interface SubscriberStats {
  confirmed: number;
  pending: number;
  unsubscribed: number;
  total: number;
  mail_configured: boolean;
  sender: string;
  recent: Subscriber[];
}

export const SendIssueRequestSchema = z.object({
  test_email: z.string().trim().email().nullable().optional(),
  attach_pdf: z.boolean().optional().default(true),
});

export type SendIssueRequest = z.infer<typeof SendIssueRequestSchema>;

export interface SendIssueResponse {
  sent: number;
  failed: number;
  skipped: number;
  test_mode: boolean;
  issue_title: string;
  errors: string[];
}
