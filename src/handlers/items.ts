import { ZodError } from "zod";
import { createStorage, ItemStorage } from "../storage/index.js";
import {
  createItemSchema,
  updateItemSchema,
  listItemsQuerySchema,
} from "../validation/item.js";

let _storage: ItemStorage | undefined;
function getStorage(): ItemStorage {
  return (_storage ??= createStorage());
}

type HandlerResult = {
  statusCode: number;
  body: unknown;
};

function validationError(error: ZodError): HandlerResult {
  return {
    statusCode: 400,
    body: {
      error: "Invalid request body",
      details: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    },
  };
}

function serverError(operation: string, error: unknown): HandlerResult {
  console.error(`Error ${operation}:`, error);
  return {
    statusCode: 500,
    body: { error: "Internal server error" },
  };
}

export async function createItemHandler(data: unknown): Promise<HandlerResult> {
  const parsed = createItemSchema.safeParse(data);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  try {
    const item = await getStorage().createItem(parsed.data);
    return {
      statusCode: 201,
      body: item,
    };
  } catch (error) {
    return serverError("creating item", error);
  }
}

export async function getItemHandler(id: string): Promise<HandlerResult> {
  try {
    const item = await getStorage().getItem(id);
    if (!item) {
      return {
        statusCode: 404,
        body: { error: "Item not found" },
      };
    }

    return {
      statusCode: 200,
      body: item,
    };
  } catch (error) {
    return serverError("getting item", error);
  }
}

export async function updateItemHandler(id: string, data: unknown): Promise<HandlerResult> {
  const parsed = updateItemSchema.safeParse(data);
  if (!parsed.success) {
    return validationError(parsed.error);
  }

  try {
    const item = await getStorage().updateItem(id, parsed.data);
    if (!item) {
      return {
        statusCode: 404,
        body: { error: "Item not found" },
      };
    }

    return {
      statusCode: 200,
      body: item,
    };
  } catch (error) {
    return serverError("updating item", error);
  }
}

export async function listItemsHandler(
  params: Record<string, string | undefined>,
): Promise<HandlerResult> {
  const parsed = listItemsQuerySchema.safeParse(params);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await getStorage().listItems(parsed.data);
    return { statusCode: 200, body: result };
  } catch (error) {
    return serverError("listing items", error);
  }
}

export async function createVersionHandler(id: string): Promise<HandlerResult> {
  try {
    const item = await getStorage().createVersion(id);
    if (!item) return { statusCode: 404, body: { error: "Item not found" } };
    return { statusCode: 201, body: item };
  } catch (error) {
    return serverError("creating version", error);
  }
}

export async function getAuditTrailHandler(id: string): Promise<HandlerResult> {
  try {
    const trail = await getStorage().getAuditTrail(id);
    if (trail.length === 0)
      return { statusCode: 404, body: { error: "Item not found" } };
    return { statusCode: 200, body: trail };
  } catch (error) {
    return serverError("getting audit trail", error);
  }
}
