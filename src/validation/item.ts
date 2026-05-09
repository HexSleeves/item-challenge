import { z } from "zod";

const itemTypeSchema = z.enum(["multiple-choice", "free-response", "essay"]);
const statusSchema = z.enum(["draft", "review", "approved", "archived"]);
const securityLevelSchema = z.enum(["standard", "secure", "highly-secure"]);

const contentSchema = z.object({
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).optional(),
  correctAnswer: z.string().trim().min(1),
  explanation: z.string().trim().min(1),
}).strict();

export const createItemSchema = z.object({
  subject: z.string().trim().min(1),
  itemType: itemTypeSchema,
  difficulty: z.number().int().min(1).max(5),
  content: contentSchema,
  metadata: z.object({
    author: z.string().trim().min(1),
    status: statusSchema,
    tags: z.array(z.string().trim().min(1)).default([]),
  }).strict(),
  securityLevel: securityLevelSchema,
}).strict();

export const updateItemSchema = z.object({
  subject: z.string().trim().min(1).optional(),
  itemType: itemTypeSchema.optional(),
  difficulty: z.number().int().min(1).max(5).optional(),
  content: contentSchema.partial().strict().optional(),
  metadata: z.object({
    author: z.string().trim().min(1).optional(),
    status: statusSchema.optional(),
    tags: z.array(z.string().trim().min(1)).optional(),
  }).strict().optional(),
  securityLevel: securityLevelSchema.optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "At least one field must be provided",
});

export const listItemsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(10),
  offset: z.coerce.number().int().min(0).default(0),
  subject: z.string().trim().min(1).optional(),
  status: statusSchema.optional(),
});

export type CreateItemInput = z.infer<typeof createItemSchema>;
export type UpdateItemInput = z.infer<typeof updateItemSchema>;
export type ListItemsQuery = z.infer<typeof listItemsQuerySchema>;
