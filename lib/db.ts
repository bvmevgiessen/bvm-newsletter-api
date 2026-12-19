import type { Newsletter } from '../models/newsletter.js';
import type { SubscriberRecord, SubscriberStatus } from '../models/subscriber.js';

export interface StatusCheck {
  id: string;
  client_name: string;
  timestamp: string;
}

/**
 * In-memory database stub replacing MongoDB/Motor.
 * Direct TCP to external MongoDB instances is unavailable in this runtime,
 * so collections are stored in memory (data resets when the container restarts).
 */
class InMemoryDatabase {
  private newsletters = new Map<string, Newsletter>();
  private subscribers = new Map<string, SubscriberRecord>();
  private statusChecks: StatusCheck[] = [];

  async getNewsletter(id: string): Promise<Newsletter | null> {
    const found = this.newsletters.get(id);
    return found ? structuredClone(found) : null;
  }

  async replaceNewsletter(doc: Newsletter): Promise<void> {
    this.newsletters.set(doc.id, structuredClone(doc));
  }

  async findSubscriberByEmail(email: string): Promise<SubscriberRecord | null> {
    const found = this.subscribers.get(email.toLowerCase());
    return found ? structuredClone(found) : null;
  }

  async findSubscriberByConfirmToken(token: string): Promise<SubscriberRecord | null> {
    for (const record of this.subscribers.values()) {
      if (record.confirm_token === token) {
        return structuredClone(record);
      }
    }
    return null;
  }

  async findSubscriberByUnsubscribeToken(token: string): Promise<SubscriberRecord | null> {
    for (const record of this.subscribers.values()) {
      if (record.unsubscribe_token === token) {
        return structuredClone(record);
      }
    }
    return null;
  }

  async replaceSubscriber(doc: SubscriberRecord): Promise<void> {
    this.subscribers.set(doc.email.toLowerCase(), structuredClone(doc));
  }

  async updateSubscriber(
    email: string,
    patch: Partial<SubscriberRecord>,
    incSendCount = 0
  ): Promise<void> {
    const key = email.toLowerCase();
    const existing = this.subscribers.get(key);
    if (!existing) return;
    const updated: SubscriberRecord = {
      ...existing,
      ...patch,
      send_count: existing.send_count + incSendCount,
    };
    this.subscribers.set(key, updated);
  }

  async countSubscribersByStatus(status: SubscriberStatus): Promise<number> {
    let count = 0;
    for (const record of this.subscribers.values()) {
      if (record.status === status) count++;
    }
    return count;
  }

  async listRecentSubscribers(limit: number): Promise<SubscriberRecord[]> {
    return Array.from(this.subscribers.values())
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }

  async listConfirmedSubscribers(limit: number): Promise<SubscriberRecord[]> {
    return Array.from(this.subscribers.values())
      .filter((r) => r.status === 'confirmed')
      .slice(0, limit)
      .map((r) => structuredClone(r));
  }

  async insertStatusCheck(doc: StatusCheck): Promise<void> {
    this.statusChecks.push(structuredClone(doc));
  }

  async listStatusChecks(limit = 1000): Promise<StatusCheck[]> {
    return this.statusChecks.slice(0, limit).map((c) => structuredClone(c));
  }

  close(): void {
    // No external socket to close for the in-memory store.
  }
}

export const db = new InMemoryDatabase();
