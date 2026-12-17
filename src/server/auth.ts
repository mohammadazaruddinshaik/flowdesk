import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { AppError } from "../domain/workflow";
import { RequestService } from "../domain/service";
import { configuration } from "./config";
import { cookieName, demo } from "./demo";
import { resolveUser, supabaseRepository } from "./supabase";

export async function runtime(readOnly = false) {
  const config = configuration();
  const jar = await cookies();
  if (config.mode === "demo") {
    const host = (await headers()).get("host");
    if (!host || !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) throw new AppError("FORBIDDEN");
    return { mode: config.mode, jar, token: jar.get(cookieName)?.value ?? "" };
  }
  const client = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(changes) {
        // Proxy persists refreshed tokens for read-only server component renders.
        if (!readOnly) for (const { name, value, options } of changes) jar.set(name, value, options);
      },
    },
  });
  return { mode: config.mode, client };
}

export async function context(readOnly = false) {
  const current = await runtime(readOnly);
  if (current.mode === "demo") {
    const { sessions, repository } = demo();
    const session = sessions.get(current.token);
    if (!session || session.expires <= Date.now()) throw new AppError("UNAUTHENTICATED");
    return { account: session.label, actor: session.actor, service: new RequestService(session.actor, repository) };
  }
  const actor = await resolveUser(current.client);
  return { account: "My account", actor, service: new RequestService(actor, supabaseRepository(current.client, actor)) };
}
