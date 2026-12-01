import { z } from "zod";
export const serviceStatus = z.enum(["ACTIVE", "MAINTENANCE", "RETIRED"]);
const name = z.string().trim().min(1).max(160);
export const toolBody = z
  .object({
    name,
    categoryId: z.uuid(),
    modelNumber: z.string().trim().max(120).default(""),
    serialNumber: z.string().trim().max(120).default(""),
    description: z.string().trim().max(2000).default(""),
    serviceStatus: serviceStatus.default("ACTIVE"),
  })
  .strict();
export const toolUpdate = z
  .object({
    name: name.optional(),
    modelNumber: z.string().trim().max(120).optional(),
    serialNumber: z.string().trim().max(120).optional(),
    description: z.string().trim().max(2000).optional(),
    serviceStatus: serviceStatus.optional(),
    expectedUpdatedAt: z.iso.datetime(),
  })
  .strict()
  .refine((value) =>
    Object.keys(value).some((key) => key !== "expectedUpdatedAt"),
  );
export const issueBody = z
  .object({
    staffId: z.uuid(),
    workOrderId: z.uuid().nullable().optional(),
    expectedReturnAt: z.iso.date().nullable().optional(),
    issueNote: z.string().trim().max(2000).default(""),
  })
  .strict();
export const returnBody = z
  .object({
    condition: z.enum(["GOOD", "DAMAGED"]),
    returnNote: z.string().trim().max(2000).default(""),
  })
  .strict()
  .refine(
    (value) => value.condition !== "DAMAGED" || value.returnNote.length > 0,
    "Describe the damage before recording a damaged return",
  );
export const pageQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export const toolsQuery = pageQuery
  .extend({
    search: z.string().trim().max(160).optional(),
    status: z
      .enum(["AVAILABLE", "ISSUED", "OVERDUE", "MAINTENANCE", "RETIRED"])
      .optional(),
    issuedTo: z.union([z.literal("me"), z.uuid()]).optional(),
  })
  .strict();
export type ToolBody = z.infer<typeof toolBody>;
export type ToolUpdate = z.infer<typeof toolUpdate>;
export type IssueBody = z.infer<typeof issueBody>;
export type ReturnBody = z.infer<typeof returnBody>;
export type ToolsQuery = z.infer<typeof toolsQuery>;
export type PageQuery = z.infer<typeof pageQuery>;

export const categoryBody = z.object({
  name: z.string().trim().min(1).max(80),
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,7}$/),
}).strict();
export const categoryUpdate = categoryBody.partial().extend({
  active: z.boolean().optional(),
  expectedUpdatedAt: z.iso.datetime(),
}).strict().refine(value => value.name !== undefined || value.code !== undefined || value.active !== undefined);
export type CategoryUpdate = z.infer<typeof categoryUpdate>;
