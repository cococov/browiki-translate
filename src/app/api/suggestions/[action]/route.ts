import { handle } from "@/server/suggestion-handler";

export async function GET(request: Request, context: RouteContext<"/api/suggestions/[action]">) {
  return handle(request, (await context.params).action);
}

export const POST = GET;
