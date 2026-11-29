import { z } from "zod";
const profile = {
  fullName: z.string().trim().min(1).max(160),
  staffNumber: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9._/-]*$/)
    .transform((value) => value.toUpperCase() || null),
  jobTitle: z.string().trim().max(100),
  department: z.string().trim().min(1).max(100),
  email: z.union([z.email().max(254), z.literal("")]),
};
export const staffCreate = z
  .object({
    username: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9._@-]{1,80}$/),
    fullName: profile.fullName,
    staffNumber: profile.staffNumber.default(null),
    jobTitle: profile.jobTitle.default(""),
    department: profile.department.default("Engineering"),
    email: profile.email.default(""),
    role: z
      .enum(["TECHNICIAN", "SUPERVISOR", "MANAGER", "ADMIN"])
      .default("TECHNICIAN"),
  })
  .strict();
export const staffUpdate = z
  .object({
    ...profile,
    role: z.enum(["TECHNICIAN", "SUPERVISOR", "MANAGER", "ADMIN"]),
    active: z.boolean(),
    expectedUpdatedAt: z.iso.datetime(),
  })
  .strict();
export const staffQuery = z
  .object({
    search: z.string().trim().max(160).default(""),
    status: z.enum(["ALL", "ACTIVE", "INACTIVE"]).default("ALL"),
    role: z.enum(["TECHNICIAN", "SUPERVISOR", "MANAGER", "ADMIN"]).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
  })
  .strict();
export type StaffCreate = z.output<typeof staffCreate>;
export type StaffUpdate = z.output<typeof staffUpdate>;
