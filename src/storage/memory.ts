/**
 * In-Memory Storage Implementation
 *
 * This is a simple in-memory storage for local development and testing.
 * Data is lost when the server restarts.
 */

import { randomUUID } from 'crypto';
import {
  ExamItem,
  CreateItemRequest,
  UpdateItemRequest,
  ListItemsQuery,
  ItemAuditAction,
  ItemAuditEvent,
} from '../types/item.js';
import { ItemStorage } from './interface.js';

function changedFields(data: UpdateItemRequest): string[] {
  return [
    ...(data.subject !== undefined ? ['subject'] : []),
    ...(data.itemType !== undefined ? ['itemType'] : []),
    ...(data.difficulty !== undefined ? ['difficulty'] : []),
    ...(data.content ? Object.keys(data.content).map((key) => `content.${key}`) : []),
    ...(data.metadata ? Object.keys(data.metadata).map((key) => `metadata.${key}`) : []),
    ...(data.securityLevel !== undefined ? ['securityLevel'] : []),
  ];
}

export class MemoryStorage implements ItemStorage {
  private items: Map<string, ExamItem> = new Map();
  private versions: Map<string, ExamItem[]> = new Map();
  private audits: Map<string, ItemAuditEvent[]> = new Map();

  private recordAudit(
    item: ExamItem,
    action: ItemAuditAction,
    changes: string[],
    timestamp = Date.now(),
  ): void {
    const history = this.audits.get(item.id) || [];
    history.push({
      action,
      changes,
      timestamp,
      itemId: item.id,
      actor: item.metadata.author,
      version: item.metadata.version,
    });
    this.audits.set(item.id, history);
  }

  async createItem(data: CreateItemRequest): Promise<ExamItem> {
    const now = Date.now();
    const item: ExamItem = {
      id: randomUUID(),
      ...data,
      metadata: {
        ...data.metadata,
        created: now,
        lastModified: now,
        version: 1,
      },
    };

    this.items.set(item.id, item);
    this.versions.set(item.id, [{ ...item }]);
    this.recordAudit(item, 'CREATE_ITEM', ['item'], now);

    return item;
  }

  async getItem(id: string): Promise<ExamItem | null> {
    return this.items.get(id) || null;
  }

  async updateItem(id: string, data: UpdateItemRequest): Promise<ExamItem | null> {
    const item = this.items.get(id);
    if (!item) return null;

    const updated: ExamItem = {
      ...item,
      ...data,
      content: data.content ? { ...item.content, ...data.content } : item.content,
      metadata: {
        ...item.metadata,
        ...(data.metadata || {}),
        lastModified: Date.now(),
        version: item.metadata.version + 1,
      },
    };

    this.items.set(id, updated);
    this.recordAudit(updated, 'UPDATE_ITEM', changedFields(data), updated.metadata.lastModified);

    // Save version history
    const history = this.versions.get(id) || [];
    history.push({ ...updated });
    this.versions.set(id, history);

    return updated;
  }

  async listItems(query: ListItemsQuery): Promise<{ items: ExamItem[]; total: number }> {
    let items = Array.from(this.items.values());

    // Filter by subject
    if (query.subject) {
      items = items.filter(item => item.subject === query.subject);
    }

    // Filter by status
    if (query.status) {
      items = items.filter(item => item.metadata.status === query.status);
    }

    const total = items.length;

    // Pagination
    const offset = query.offset || 0;
    const limit = query.limit || 10;
    items = items.slice(offset, offset + limit);

    return { items, total };
  }

  async createVersion(id: string): Promise<ExamItem | null> {
    const item = this.items.get(id);
    if (!item) return null;

    // Create a new version (copy of current state)
    const newVersion: ExamItem = {
      ...item,
      metadata: {
        ...item.metadata,
        version: item.metadata.version + 1,
        lastModified: Date.now(),
      },
    };

    this.items.set(id, newVersion);
    this.recordAudit(newVersion, 'CREATE_VERSION', ['metadata.version'], newVersion.metadata.lastModified);

    const history = this.versions.get(id) || [];
    history.push({ ...newVersion });
    this.versions.set(id, history);

    return newVersion;
  }

  async getAuditTrail(id: string): Promise<ItemAuditEvent[]> {
    return this.audits.get(id) || [];
  }
}
