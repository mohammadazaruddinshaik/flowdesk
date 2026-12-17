import { parse, requestId, transition } from "@/domain/validation";
import { context } from "@/server/auth";
import { body, respond } from "@/server/http";

export function POST(request: Request, route: RouteContext<"/api/requests/[id]/transitions">) {
  return respond(async () => {
    const input = await body(request);
    const { service } = await context();
    const id = parse(requestId, (await route.params).id, "id");
    return service.transitionRequest(id, parse(transition, input));
  });
}
