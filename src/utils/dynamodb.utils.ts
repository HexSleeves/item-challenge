import {
  ExamItem,
  ItemAuditAction,
  ItemAuditEvent,
  ListItemsQuery,
  UpdateItemRequest,
} from "../types/item.js";

export type ItemVersionRecord = ExamItem & {
  itemKey: string;
  recordKey: `VERSION#${string}`;
};


export type ItemMetadataRecord = ExamItem & {
  itemKey: string;
  recordKey: 'METADATA';
  statusKey: string;
  statusUpdatedKey: string;
  subjectKey: string;
  subjectUpdatedKey: string;
};

export function itemKey(id: string): string {
  return `ITEM#${id}`;
}

export function metadataRecordKey(): 'METADATA' {
  return 'METADATA';
}

export function versionRecordKey(version: number): `VERSION#${string}` {
  return `VERSION#${String(version).padStart(6, '0')}`;
}

export function statusKey(status: string): string {
  return `STATUS#${status}`;
}

export function statusUpdatedKey(lastModified: number, id: string): string {
  return `UPDATED#${lastModified}#ITEM#${id}`;
}

export function subjectKey(subject: string): string {
  return `SUBJECT#${subject}`;
}

export function subjectUpdatedKey(lastModified: number, id: string): string {
  return `UPDATED#${lastModified}#ITEM#${id}`;
}

export function toMetadataRecord(item: ExamItem): ItemMetadataRecord {
  return {
    ...item,
    itemKey: itemKey(item.id),
    recordKey: metadataRecordKey(),
    statusKey: statusKey(item.metadata.status),
    statusUpdatedKey: statusUpdatedKey(item.metadata.lastModified, item.id),
    subjectKey: subjectKey(item.subject),
    subjectUpdatedKey: subjectUpdatedKey(item.metadata.lastModified, item.id),
  };
}

export function toVersionRecord(item: ExamItem): ItemVersionRecord {
  return {
    ...item,
    itemKey: itemKey(item.id),
    recordKey: versionRecordKey(item.metadata.version),
  };
}

export function toAuditRecord(
  item: ExamItem,
  action: ItemAuditAction,
  changes: string[],
  timestamp: number,
): ItemAuditEvent {
  return {
    itemId: item.id,
    timestamp,
    action,
    changes,
    actor: item.metadata.author,
    version: item.metadata.version,
  };
}

export function fromItemRecord(record: Record<string, unknown> | undefined): ExamItem | null {
  if (!record) return null;
  const {
    itemKey: _itemKey,
    recordKey: _recordKey,
    statusKey: _statusKey,
    statusUpdatedKey: _statusUpdatedKey,
    subjectKey: _subjectKey,
    subjectUpdatedKey: _subjectUpdatedKey,
    ...examItem
  } = record;
  return examItem as unknown as ExamItem;
}

export function createListItemsFilter(query: ListItemsQuery) {
  return (item: ExamItem | null): item is ExamItem => {
    if (!item) return false;
    if (query.status && item.metadata.status !== query.status) return false;
    if (query.subject && item.subject !== query.subject) return false;
    return true;
  };
}

export function changedFields(data: UpdateItemRequest): string[] {
  return [
    ...(data.subject !== undefined ? ['subject'] : []),
    ...(data.itemType !== undefined ? ['itemType'] : []),
    ...(data.difficulty !== undefined ? ['difficulty'] : []),
    ...(data.securityLevel !== undefined ? ['securityLevel'] : []),
    ...(data.content ? Object.keys(data.content).map((key) => `content.${key}`) : []),
    ...(data.metadata ? Object.keys(data.metadata).map((key) => `metadata.${key}`) : []),
  ];
}
