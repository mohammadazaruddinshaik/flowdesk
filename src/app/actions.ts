"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { runtime } from "@/server/auth";
import { cookieName, demo, lifetime, startSession } from "@/server/demo";
import { resolveUser } from "@/server/supabase";
import { requireOrigin } from "@/server/http";

async function actionRuntime() {
  const h = await headers();
  const protocol = process.env.NODE_ENV === "production" || h.get("x-forwarded-proto") === "https" ? "https:" : "http:";
  requireOrigin(h, protocol);
  return runtime();
}

export async function signIn(form: FormData) {
  const current = await actionRuntime();
  if (current.mode === "demo") {
    const token = startSession(form.get("account"));
    if (!token) redirect("/sign-in?error=1");
    demo().sessions.delete(current.token);
    current.jar.set(cookieName, token, { path: "/", httpOnly: true, sameSite: "strict", maxAge: lifetime });
  } else {
    const email = form.get("email");
    const password = form.get("password");
    if (typeof email !== "string" || typeof password !== "string" || !password) redirect("/sign-in?error=1");
    const { error } = await current.client.auth.signInWithPassword({ email: email.trim(), password });
    if (error) redirect("/sign-in?error=1");
    try {
      await resolveUser(current.client);
    } catch {
      await current.client.auth.signOut({ scope: "local" });
      redirect("/sign-in?error=1");
    }
  }
  redirect("/");
}

export async function signOut() {
  const current = await actionRuntime();
  if (current.mode === "demo") {
    demo().sessions.delete(current.token);
    current.jar.delete(cookieName);
  } else {
    const { error } = await current.client.auth.signOut({ scope: "local" });
    if (error) throw new Error("Sign-out failed. Please retry.");
  }
  redirect("/sign-in");
}
