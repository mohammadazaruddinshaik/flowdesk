import { parse, requestId } from "@/domain/validation";
import { context } from "@/server/auth";
import { respond } from "@/server/http";

export function GET(_: Request, route: RouteContext<"/api/requests/[id]">) {
  return respond(async () => {
    const { service } = await context();
    return service.getRequest(parse(requestId, (await route.params).id, "id"));
  });
}
