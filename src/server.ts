import { createServer, IncomingMessage, ServerResponse } from "http";
import {
  createItemHandler,
  getItemHandler,
  updateItemHandler,
  listItemsHandler,
  createVersionHandler,
  getAuditTrailHandler,
} from "./handlers/items.js";

const PORT = process.env.PORT || 3000;

type HandlerResult = { statusCode: number; body: unknown };

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk));
    req.on("end", () => resolve(body));
  });
}

function sendJson(res: ServerResponse, statusCode: number, body: unknown) {
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(body != null ? JSON.stringify(body) : "");
}

function matchRoute(
  method: string,
  pathname: string,
): { handler: string; id?: string } | null {
  const m = pathname.match(/^\/api\/items(?:\/([^/]+)(?:\/(versions|audit))?)?$/);
  if (!m) return null;

  const id = m[1];
  const sub = m[2];

  if (!id) {
    if (method === "GET") return { handler: "list" };
    if (method === "POST") return { handler: "create" };
    return null;
  }

  if (sub === "versions" && method === "POST") return { handler: "createVersion", id };
  if (sub === "audit" && method === "GET") return { handler: "getAudit", id };
  if (sub) return null;

  if (method === "GET") return { handler: "get", id };
  if (method === "PUT") return { handler: "update", id };
  return null;
}

async function route(
  handler: string,
  id: string | undefined,
  parsedBody: unknown,
  searchParams: URLSearchParams,
): Promise<HandlerResult> {
  switch (handler) {
    case "create":
      return createItemHandler(parsedBody);
    case "list": {
      const params: Record<string, string | undefined> = {};
      searchParams.forEach((v, k) => (params[k] = v));
      return listItemsHandler(params);
    }
    case "get":
      return getItemHandler(id!);
    case "update":
      return updateItemHandler(id!, parsedBody);
    case "createVersion":
      return createVersionHandler(id!);
    case "getAudit":
      return getAuditTrailHandler(id!);
    default:
      return { statusCode: 404, body: { error: "Route not found" } };
  }
}

async function handleRequest(req: IncomingMessage, res: ServerResponse) {
  const { method, url } = req;
  const body = await readBody(req);

  console.log(`${method} ${url}`);

  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const requestUrl = new URL(url || "/", `http://${req.headers.host || "localhost"}`);
    const matched = matchRoute(method!, requestUrl.pathname);

    if (!matched) {
      sendJson(res, 404, { error: "Route not found" });
      return;
    }

    let parsedBody: unknown = null;
    if (body) {
      try {
        parsedBody = JSON.parse(body);
      } catch {
        sendJson(res, 400, { error: "Invalid JSON body" });
        return;
      }
    }

    const result = await route(matched.handler, matched.id, parsedBody, requestUrl.searchParams);
    sendJson(res, result.statusCode, result.body);
  } catch (error) {
    console.error("Server error:", error);
    sendJson(res, 500, { error: "Internal server error" });
  }
}

const server = createServer(handleRequest);

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`\nEndpoints:`);
  console.log(`  GET    http://localhost:${PORT}/api/items`);
  console.log(`  POST   http://localhost:${PORT}/api/items`);
  console.log(`  GET    http://localhost:${PORT}/api/items/:id`);
  console.log(`  PUT    http://localhost:${PORT}/api/items/:id`);
  console.log(`  POST   http://localhost:${PORT}/api/items/:id/versions`);
  console.log(`  GET    http://localhost:${PORT}/api/items/:id/audit`);
});
