import { describe, expect, it } from "vitest";
import type { ExamItem } from "../types/item.js";
import { resolveDynamoDBTableNames } from "../storage/dynamodb.js";
import {
  fromItemRecord,
  toMetadataRecord,
  toVersionRecord,
  versionRecordKey,
} from "../utils/dynamodb.utils.js";

const item: ExamItem = {
  id: "abc123",
  subject: "AP Biology",
  itemType: "multiple-choice",
  difficulty: 3,
  content: {
    question: "What is photosynthesis?",
    options: ["A", "B", "C", "D"],
    correctAnswer: "A",
    explanation: "Photosynthesis is the process...",
  },
  metadata: {
    author: "test-author",
    created: 1778341200000,
    lastModified: 1778343000000,
    version: 4,
    status: "draft",
    tags: ["biology"],
  },
  securityLevel: "standard",
};

describe("DynamoDB item records", () => {
  it("uses Terraform-provided DynamoDB table environment names", () => {
    expect(
      resolveDynamoDBTableNames({
        DYNAMODB_TABLE_NAME: "items-from-terraform",
        DYNAMODB_AUDIT_TABLE_NAME: "audit-from-terraform",
      }),
    ).toEqual({
      tableName: "items-from-terraform",
      auditTableName: "audit-from-terraform",
    });
  });

  it("falls back to shorter local table environment names", () => {
    expect(
      resolveDynamoDBTableNames({
        TABLE_NAME: "local-items",
        AUDIT_TABLE_NAME: "local-audit",
      }),
    ).toEqual({
      tableName: "local-items",
      auditTableName: "local-audit",
    });
  });

  it("builds metadata records with itemKey/recordKey and index keys", () => {
    const record = toMetadataRecord(item);

    expect(record.itemKey).toBe("ITEM#abc123");
    expect(record.recordKey).toBe("METADATA");
    expect(record.statusKey).toBe("STATUS#draft");
    expect(record.statusUpdatedKey).toBe("UPDATED#1778343000000#ITEM#abc123");
    expect(record.subjectKey).toBe("SUBJECT#AP Biology");
    expect(record.subjectUpdatedKey).toBe("UPDATED#1778343000000#ITEM#abc123");
  });

  it("builds padded version sort keys", () => {
    expect(versionRecordKey(1)).toBe("VERSION#000001");
    expect(versionRecordKey(4)).toBe("VERSION#000004");
    expect(versionRecordKey(123)).toBe("VERSION#000123");
    expect(toVersionRecord(item).recordKey).toBe("VERSION#000004");
  });

  it("strips storage-only keys from API items", () => {
    const record = toMetadataRecord(item);
    const apiItem = fromItemRecord(record as unknown as Record<string, unknown>);

    expect(apiItem).toEqual(item);
    expect(apiItem).toHaveProperty("metadata.version", 4);
    expect(apiItem).not.toHaveProperty("itemKey");
    expect(apiItem).not.toHaveProperty("recordKey");
    expect(apiItem).not.toHaveProperty("statusKey");
    expect(apiItem).not.toHaveProperty("statusUpdatedKey");
    expect(apiItem).not.toHaveProperty("subjectKey");
    expect(apiItem).not.toHaveProperty("subjectUpdatedKey");
  });
});
