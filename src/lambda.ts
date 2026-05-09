import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyResultV2,
} from "aws-lambda";
import {
  createItemHandler,
  getItemHandler,
  updateItemHandler,
  listItemsHandler,
  createVersionHandler,
  getAuditTrailHandler,
} from "./handlers/items.js";

function json(statusCode: number, body: unknown): APIGatewayProxyResultV2 {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function parseBody(body: string | null | undefined): unknown {
  if (!body) return null;
  return JSON.parse(body);
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyResultV2> {
  const method = event.requestContext.http.method;
  const path = event.rawPath;
  const pathParts = path.split("/").filter(Boolean);
  const id = event.pathParameters?.id ?? (pathParts.length >= 3 ? pathParts[2] : undefined);

  try {
    // POST /api/items
    if (method === "POST" && path === "/api/items") {
      const result = await createItemHandler(parseBody(event.body));
      return json(result.statusCode, result.body);
    }

    // GET /api/items (list)
    if (method === "GET" && pathParts.length === 2 && pathParts[0] === "api" && pathParts[1] === "items") {
      const params = event.queryStringParameters ?? {};
      const result = await listItemsHandler(params);
      return json(result.statusCode, result.body);
    }

    // POST /api/items/:id/versions
    if (method === "POST" && id && pathParts.length === 4 && pathParts[3] === "versions") {
      const result = await createVersionHandler(id);
      return json(result.statusCode, result.body);
    }

    // GET /api/items/:id/audit
    if (method === "GET" && id && pathParts.length === 4 && pathParts[3] === "audit") {
      const result = await getAuditTrailHandler(id);
      return json(result.statusCode, result.body);
    }

    // GET /api/items/:id
    if (method === "GET" && id && pathParts.length === 3) {
      const result = await getItemHandler(id);
      return json(result.statusCode, result.body);
    }

    // PUT /api/items/:id
    if (method === "PUT" && id && pathParts.length === 3) {
      const result = await updateItemHandler(id, parseBody(event.body));
      return json(result.statusCode, result.body);
    }

    return json(404, { error: "Not found" });
  } catch (error) {
    if (error instanceof SyntaxError) {
      return json(400, { error: "Invalid JSON body" });
    }

    console.error("Lambda error:", error);
    return json(500, { error: "Internal server error" });
  }
}
