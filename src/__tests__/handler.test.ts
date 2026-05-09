/**
 * Example Test File
 *
 * This demonstrates how to write tests for your handlers.
 * You can use this as a template for testing your implemented endpoints.
 *
 * To run tests:
 *   pnpm test           - Run once
 *   pnpm test:watch     - Run in watch mode
 *   pnpm test:ui        - Run with interactive UI
 */

import { describe, expect, it } from "vitest";
import {
  createItemHandler,
  getAuditTrailHandler,
  getItemHandler,
  updateItemHandler,
} from "../handlers/items.js";

type TestItem = {
  id: string;
  subject: string;
  difficulty: number;
  content: {
    question: string;
    explanation: string;
  };
  metadata: {
    author: string;
    lastModified: number;
    status: string;
    version: number;
  };
};

function expectRecord(
  value: unknown,
): asserts value is Record<string, unknown> {
  expect(value).toBeTypeOf("object");
  expect(value).not.toBeNull();
}

function expectItem(value: unknown): asserts value is TestItem {
  expectRecord(value);
  expect(value).toHaveProperty("id");
  expect(value).toHaveProperty("metadata");
  expect(value).toHaveProperty("content");
}

describe("Example Handlers", () => {
  const validItem = {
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
      status: "draft",
      tags: ["biology", "photosynthesis"],
    },
    securityLevel: "standard",
  };

  describe("createItemHandler", () => {
    it("should create an item successfully", async () => {
      const result = await createItemHandler(validItem);

      expect(result.statusCode).toBe(201);
      expectItem(result.body);
      expect(result.body).toHaveProperty("id");
      expect(result.body.subject).toBe("AP Biology");
      expect(result.body.metadata).toHaveProperty("author", "test-author");
    });

    it("should reject invalid item data", async () => {
      const result = await createItemHandler({
        ...validItem,
        difficulty: 6,
      });

      expect(result.statusCode).toBe(400);
      expect(result.body).toHaveProperty("error", "Invalid request body");
    });
  });

  describe("getItemHandler", () => {
    it("should return 404 for non-existent item", async () => {
      const result = await getItemHandler("non-existent-id");

      expect(result.statusCode).toBe(404);
      expectRecord(result.body);
      expect(result.body).toHaveProperty("error");
      expect(result.body.error).toBe("Item not found");
    });

    it("should retrieve an existing item", async () => {
      const createResult = await createItemHandler({
        ...validItem,
        subject: "AP Calculus",
        itemType: "free-response",
        content: {
          question: "Calculate the derivative...",
          correctAnswer: "42",
          explanation: "Using the chain rule...",
        },
        metadata: {
          author: "test-author",
          status: "approved",
          tags: ["calculus", "derivatives"],
        },
      });
      expectItem(createResult.body);
      expect(createResult.body).toHaveProperty("id");
      const itemId = createResult.body.id;

      // Then retrieve it
      const getResult = await getItemHandler(itemId);

      expect(getResult.statusCode).toBe(200);
      expectItem(getResult.body);
      expect(getResult.body).toHaveProperty("id", itemId);
      expect(getResult.body.subject).toBe("AP Calculus");
    });
  });

  describe("updateItemHandler", () => {
    it("should update an existing item and increment the version", async () => {
      const createResult = await createItemHandler(validItem);
      expectItem(createResult.body);
      expect(createResult.body).toHaveProperty("id");

      const result = await updateItemHandler(createResult.body.id, {
        difficulty: 4,
        content: { explanation: "Updated explanation" },
        metadata: { status: "review" },
      });

      expect(result.statusCode).toBe(200);
      expectItem(result.body);
      expect(result.body).toHaveProperty("difficulty", 4);
      expect(result.body.content.explanation).toBe("Updated explanation");
      expect(result.body.content.question).toBe(validItem.content.question);
      expect(result.body.metadata.status).toBe("review");
      expect(result.body.metadata.version).toBe(
        createResult.body.metadata.version + 1,
      );
      expect(result.body.metadata.lastModified).toBeGreaterThanOrEqual(
        createResult.body.metadata.lastModified,
      );

      const auditResult = await getAuditTrailHandler(createResult.body.id);
      expect(auditResult.statusCode).toBe(200);
      expect(auditResult.body).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            itemId: createResult.body.id,
            action: "UPDATE_ITEM",
            changes: expect.arrayContaining([
              "difficulty",
              "content.explanation",
              "metadata.status",
            ]),
          }),
        ]),
      );
    });

    it("should reject invalid updates", async () => {
      const result = await updateItemHandler("some-id", {
        metadata: { version: 99 },
      });

      expect(result.statusCode).toBe(400);
      expect(result.body).toHaveProperty("error", "Invalid request body");
    });

    it("should return 404 for missing items", async () => {
      const result = await updateItemHandler("missing-id", {
        difficulty: 2,
      });

      expect(result.statusCode).toBe(404);
      expect(result.body).toHaveProperty("error", "Item not found");
    });
  });
});
