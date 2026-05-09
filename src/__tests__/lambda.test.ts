import { describe, expect, it } from "vitest";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { handler } from "../lambda.js";

function makeEvent(
  overrides: Partial<APIGatewayProxyEventV2> & {
    method?: string;
    path?: string;
    pathParams?: Record<string, string>;
    query?: Record<string, string>;
  },
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: overrides.path ?? "/",
    rawQueryString: "",
    headers: {},
    isBase64Encoded: false,
    requestContext: {
      accountId: "123",
      apiId: "api",
      domainName: "test",
      domainPrefix: "test",
      http: {
        method: overrides.method ?? "GET",
        path: overrides.path ?? "/",
        protocol: "HTTP/1.1",
        sourceIp: "127.0.0.1",
        userAgent: "test",
      },
      requestId: "req-1",
      routeKey: "$default",
      stage: "$default",
      time: "01/Jan/2025:00:00:00 +0000",
      timeEpoch: 0,
    },
    ...(overrides.body !== undefined && { body: overrides.body }),
    ...(overrides.pathParams && { pathParameters: overrides.pathParams }),
    ...(overrides.query && { queryStringParameters: overrides.query }),
  } as APIGatewayProxyEventV2;
}

function parseResponse(result: unknown): { statusCode: number; body: unknown } {
  const res = result as { statusCode: number; body?: string };
  return {
    statusCode: res.statusCode,
    body: res.body ? JSON.parse(res.body) : null,
  };
}

const validItem = {
  subject: "AP History",
  itemType: "essay",
  difficulty: 2,
  content: {
    question: "Describe the causes of WWI",
    correctAnswer: "Alliances, militarism...",
    explanation: "Multiple factors...",
  },
  metadata: {
    author: "lambda-test",
    status: "draft",
    tags: ["history"],
  },
  securityLevel: "standard",
};

describe("Lambda handler routing", () => {
  describe("Error handling", () => {
    it("returns 404 for unknown routes", async () => {
      const event = makeEvent({ method: "GET", path: "/api/unknown" });
      const { statusCode } = parseResponse(await handler(event));
      expect(statusCode).toBe(404);
    });

    it("returns 400 for invalid JSON body", async () => {
      const event = makeEvent({
        method: "POST",
        path: "/api/items",
        body: "not json",
      });
      const { statusCode, body } = parseResponse(await handler(event));
      expect(statusCode).toBe(400);
      expect(body).toHaveProperty("error", "Invalid JSON body");
    });
  });

  it("GET /api/items lists items", async () => {
    const event = makeEvent({ method: "GET", path: "/api/items" });
    const { statusCode, body } = parseResponse(await handler(event));
    expect(statusCode).toBe(200);
    expect(body).toHaveProperty("items");
    expect(body).toHaveProperty("total");
  });

  it("GET /api/items/:id retrieves an item", async () => {
    const createEvent = makeEvent({
      method: "POST",
      path: "/api/items",
      body: JSON.stringify(validItem),
    });
    const created = parseResponse(await handler(createEvent));
    const id = (created.body as { id: string }).id;

    const getEvent = makeEvent({
      method: "GET",
      path: `/api/items/${id}`,
      pathParams: { id },
    });

    const { statusCode, body } = parseResponse(await handler(getEvent));
    expect(statusCode).toBe(200);
    expect(body).toHaveProperty("id", id);
  });

  it("POST /api/items creates an item", async () => {
    const event = makeEvent({
      method: "POST",
      path: "/api/items",
      body: JSON.stringify(validItem),
    });

    const { statusCode, body } = parseResponse(await handler(event));
    expect(statusCode).toBe(201);
    expect(body).toHaveProperty("id");
  });

  it("PUT /api/items/:id updates an item", async () => {
    const createEvent = makeEvent({
      method: "POST",
      path: "/api/items",
      body: JSON.stringify(validItem),
    });
    const created = parseResponse(await handler(createEvent));
    const id = (created.body as { id: string }).id;

    const updateEvent = makeEvent({
      method: "PUT",
      path: `/api/items/${id}`,
      pathParams: { id },
      body: JSON.stringify({ difficulty: 5 }),
    });

    const { statusCode, body } = parseResponse(await handler(updateEvent));
    expect(statusCode).toBe(200);
    expect(body).toHaveProperty("difficulty", 5);
  });
});
