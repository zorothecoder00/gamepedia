import { NextRequest } from "next/server";
import { paginated, serverError, getPagination } from "@/lib/api";
import { getGeneralRanking } from "@/lib/general-ranking";

// GET /api/rankings/general — classement cumulé de tous les opus FIFA / EA Sports FC
export async function GET(request: NextRequest) {
  try {
    const { page, limit, skip } = getPagination(request.nextUrl.searchParams);
    const entries = await getGeneralRanking();
    return paginated(entries.slice(skip, skip + limit), entries.length, page, limit);
  } catch {
    return serverError();
  }
}
