/**
 * DynamoDB Storage Implementation (Optional)
 *
 * This implementation uses AWS DynamoDB for persistent storage.
 *
 * To use this:
 * 1. Set environment variable: USE_DYNAMODB=true
 * 2. Configure AWS credentials (or use DynamoDB Local)
 * 3. Set DYNAMODB_TABLE_NAME and DYNAMODB_AUDIT_TABLE_NAME (or use defaults)
 *
 * For DynamoDB Local:
 * - Download from: https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/DynamoDBLocal.html
 * - Run: java -Djava.library.path=./DynamoDBLocal_lib -jar DynamoDBLocal.jar -sharedDb
 * - Set DYNAMODB_ENDPOINT=http://localhost:8000
 */

import { DynamoDBClient, QueryCommandInput } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteCommand,
  TransactWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { randomUUID } from "crypto";
import {
  ExamItem,
  CreateItemRequest,
  UpdateItemRequest,
  ListItemsQuery,
  ItemAuditAction,
  ItemAuditEvent,
} from "../types/item.js";
import { ItemStorage } from "./interface.js";
import {
  createListItemsFilter,
  changedFields,
  fromItemRecord,
  itemKey,
  metadataRecordKey,
  statusKey,
  subjectKey,
  toAuditRecord,
  toMetadataRecord,
  toVersionRecord,
} from "../utils/dynamodb.utils.js";

const DEFAULT_TABLE_NAME = "ExamItems";
const DEFAULT_AUDIT_TABLE_NAME = "ExamItemAuditEvents";

const INDEXES = {
  ItemsByStatus: "ItemsByStatus",
  ItemsBySubject: "ItemsBySubject",
};

type TransactItem = NonNullable<
  TransactWriteCommandInput["TransactItems"]
>[number];
type PutItem = NonNullable<TransactItem["Put"]>;

export const resolveDynamoDBTableNames = (env: NodeJS.ProcessEnv) => ({
  tableName: env.DYNAMODB_TABLE_NAME || env.TABLE_NAME || DEFAULT_TABLE_NAME,
  auditTableName:
    env.DYNAMODB_AUDIT_TABLE_NAME ||
    env.AUDIT_TABLE_NAME ||
    DEFAULT_AUDIT_TABLE_NAME,
});

const putMetadataRecord = (
  tableName: string,
  item: ExamItem,
  putOverrides: Omit<Partial<PutItem>, "TableName" | "Item"> = {},
): TransactItem => {
  return {
    Put: {
      TableName: tableName,
      Item: toMetadataRecord(item),
      ...putOverrides,
    },
  };
};

const putVersionRecord = (tableName: string, item: ExamItem): TransactItem => {
  return {
    Put: {
      TableName: tableName,
      Item: toVersionRecord(item),
      ConditionExpression:
        "attribute_not_exists(itemKey) AND attribute_not_exists(recordKey)",
    },
  };
};

const putAuditRecord = (
  tableName: string,
  item: ExamItem,
  action: ItemAuditAction,
  changes: string[],
  timestamp: number,
): TransactItem => {
  return {
    Put: {
      TableName: tableName,
      Item: toAuditRecord(item, action, changes, timestamp),
    },
  };
};

export class DynamoDBStorage implements ItemStorage {
  private client: DynamoDBDocumentClient;
  private tableName: string;
  private auditTableName: string;

  constructor() {
    const dynamoClient = new DynamoDBClient({
      region: process.env.AWS_REGION || "us-east-1",
      ...(process.env.DYNAMODB_ENDPOINT && {
        endpoint: process.env.DYNAMODB_ENDPOINT,
      }),
    });

    const { tableName, auditTableName } = resolveDynamoDBTableNames(process.env);

    this.client = DynamoDBDocumentClient.from(dynamoClient);
    this.tableName = tableName;
    this.auditTableName = auditTableName;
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

    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          putMetadataRecord(this.tableName, item, {
            ConditionExpression:
              "attribute_not_exists(itemKey) AND attribute_not_exists(recordKey)",
          }),
          putVersionRecord(this.tableName, item),
          putAuditRecord(
            this.auditTableName,
            item,
            "CREATE_ITEM",
            ["item"],
            now,
          ),
        ],
      }),
    );

    return item;
  }

  async getItem(id: string): Promise<ExamItem | null> {
    const result = await this.client.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          itemKey: itemKey(id),
          recordKey: metadataRecordKey(),
        },
      }),
    );

    return fromItemRecord(result.Item);
  }

  async updateItem(
    id: string,
    data: UpdateItemRequest,
  ): Promise<ExamItem | null> {
    const existing = await this.getItem(id);
    if (!existing) return null;

    const now = Date.now();
    const updated: ExamItem = {
      ...existing,
      ...data,
      content: data.content
        ? { ...existing.content, ...data.content }
        : existing.content,
      metadata: {
        ...existing.metadata,
        ...(data.metadata || {}),
        lastModified: now,
        version: existing.metadata.version + 1,
      },
    };

    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          putMetadataRecord(this.tableName, updated, {
            ConditionExpression: "#metadata.#version = :expectedVersion",
            ExpressionAttributeNames: {
              "#metadata": "metadata",
              "#version": "version",
            },
            ExpressionAttributeValues: {
              ":expectedVersion": existing.metadata.version,
            },
          }),
          putVersionRecord(this.tableName, updated),
          putAuditRecord(
            this.auditTableName,
            updated,
            "UPDATE_ITEM",
            changedFields(data),
            now,
          ),
        ],
      }),
    );

    return updated;
  }

  async listItems(
    query: ListItemsQuery,
  ): Promise<{ items: ExamItem[]; total: number }> {
    const limit = query.limit || 10;
    const offset = query.offset || 0;
    const fetchLimit = offset + limit;

    const command = this.buildListItemsCommand(query, fetchLimit);
    const result = await this.client.send(command);

    const allItems = (result.Items || [])
      .map((item) => fromItemRecord(item))
      .filter(createListItemsFilter(query));

    const items = allItems.slice(offset, offset + limit);
    return { items, total: allItems.length };
  }

  async createVersion(id: string): Promise<ExamItem | null> {
    const existing = await this.getItem(id);
    if (!existing) return null;

    const now = Date.now();
    const newVersion: ExamItem = {
      ...existing,
      metadata: {
        ...existing.metadata,
        version: existing.metadata.version + 1,
        lastModified: now,
      },
    };

    await this.client.send(
      new TransactWriteCommand({
        TransactItems: [
          putMetadataRecord(this.tableName, newVersion, {
            ConditionExpression: "#metadata.#version = :expectedVersion",
            ExpressionAttributeNames: {
              "#metadata": "metadata",
              "#version": "version",
            },
            ExpressionAttributeValues: {
              ":expectedVersion": existing.metadata.version,
            },
          }),
          putVersionRecord(this.tableName, newVersion),
          putAuditRecord(
            this.auditTableName,
            newVersion,
            "CREATE_VERSION",
            ["metadata.version"],
            now,
          ),
        ],
      }),
    );

    return newVersion;
  }

  async getAuditTrail(id: string): Promise<ItemAuditEvent[]> {
    const result = await this.client.send(
      new QueryCommand({
        TableName: this.auditTableName,
        KeyConditionExpression: "itemId = :itemId",
        ExpressionAttributeValues: {
          ":itemId": id,
        },
        ScanIndexForward: true,
      }),
    );

    return (result.Items || []) as ItemAuditEvent[];
  }

  private buildListItemsCommand(query: ListItemsQuery, limit: number) {
    const baseQuery = {
      Limit: limit,
      TableName: this.tableName,
      // Default to descending order
      ScanIndexForward: false,
    } satisfies QueryCommandInput;

    // Filter by status
    if (query.status) {
      return new QueryCommand({
        ...baseQuery,
        IndexName: INDEXES.ItemsByStatus,
        KeyConditionExpression: "statusKey = :pk",
        ExpressionAttributeValues: {
          ":pk": statusKey(query.status),
        },
      });
    }

    // Filter by subject
    if (query.subject) {
      return new QueryCommand({
        ...baseQuery,
        IndexName: INDEXES.ItemsBySubject,
        KeyConditionExpression: "subjectKey = :pk",
        ExpressionAttributeValues: {
          ":pk": subjectKey(query.subject),
        },
      });
    }

    // Scan all items
    return new ScanCommand({
      TableName: this.tableName,
      Limit: limit,
      FilterExpression: "recordKey = :metadata",
      ExpressionAttributeValues: {
        ":metadata": metadataRecordKey(),
      },
    });
  }

}
