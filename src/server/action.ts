import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import type { FormState } from "@/lib/form";
import type { Profile } from "./db/schema";
import { requireUser } from "./session";
import { log, UserError } from "./support";

/**
 * Where to go after a create action, from the form's optional `returnTo`
 * field. Only paths on this site are accepted; "{id}" becomes the new record's id.
 */
export function returnPath(formData: FormData, fallback: string, id?: string): string {
  const requested = formData.get("returnTo");
  if (typeof requested !== "string" || !requested.startsWith("/") || requested.startsWith("//") || requested.includes("\\")) return fallback;
  return id ? requested.replaceAll("{id}", id) : requested;
}

/**
 * Shared shell for server actions: authenticate, validate the form with a
 * schema, run, and turn failures into something the form can show. Unexpected
 * errors are logged and never leak details to the client.
 */
export async function runAction<S extends z.ZodType>(
  formData: FormData,
  schema: S,
  handler: (user: Profile, input: z.infer<S>) => Promise<FormState | void>,
): Promise<FormState> {
  try {
    const user = await requireUser();
    const parsed = schema.safeParse(Object.fromEntries(formData));
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
      return { error: "Please check the highlighted fields.", fieldErrors };
    }
    return (await handler(user, parsed.data)) ?? { ok: true };
  } catch (error) {
    unstable_rethrow(error); // let redirect() and notFound() through
    if (error instanceof UserError) return { error: error.message };
    log("error", "action.failed", { error: error instanceof Error ? error.message : String(error) });
    return { error: "Something went wrong on our side. Nothing was changed; please try again." };
  }
}
