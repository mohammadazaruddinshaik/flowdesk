import { extractionInput, parse } from "@/domain/validation";
import { context } from "@/server/auth";
import { extractDraft } from "@/server/extraction";
import { body, respond } from "@/server/http";

export function POST(request: Request) {
  return respond(async () => {
    const input = await body(request);
    const { actor } = await context();
    return extractDraft(actor, parse(extractionInput, input).text);
  });
}
