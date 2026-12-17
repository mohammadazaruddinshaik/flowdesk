import { redirect } from "next/navigation";
import { AppError } from "@/domain/workflow";
import { context } from "@/server/auth";
import { Workspace } from "@/components/workspace";
import { draftingEnabled } from "@/server/extraction";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { actor, service, account } = await context(true).catch(error => {
    if (error instanceof AppError && error.code === "UNAUTHENTICATED") redirect("/sign-in");
    if (error instanceof AppError && error.code === "FORBIDDEN") redirect("/sign-in?error=1");
    throw error;
  });
  const { items } = await service.listRequests();
  return <Workspace key={actor.id} initial={items} actor={actor} account={account} ai={draftingEnabled()}/>;
}
