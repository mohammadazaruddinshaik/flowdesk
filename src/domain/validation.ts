import { z } from "zod";
import { actions, AppError, statuses } from "./workflow";

const text = (limit: number) => z.string().trim().min(1)
  .refine(value => !value.includes("\0") && value.isWellFormed() && [...value].length <= limit,
    "Use valid text up to " + limit + " characters.");
export const creation = z.strictObject({ title: text(160), description: text(5000) });
export const requestId = z.string().trim().toLowerCase().pipe(z.uuid());
export const statusFilter = z.strictObject({ status: z.string().trim().pipe(z.enum(statuses)).optional() });
export const action = z.string().trim().pipe(z.enum(actions));
export const expectedVersion = z.number().int().positive().max(2147483647);
export const transition = z.strictObject({ action, expectedVersion });
export const extractionInput = z.strictObject({ text: text(6000) });
export const extractionOutput = creation;

export function parse<T>(schema: z.ZodType<T>, input: unknown, root = "body"): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields: Record<string, string[]> = Object.create(null);
  for (const issue of result.error.issues) {
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys) fields[key] = ["Unexpected field."];
    } else {
      (fields[issue.path.join(".") || root] ??= []).push(issue.message);
    }
  }
  throw new AppError("INVALID_INPUT", fields);
}
