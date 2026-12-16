import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { getDb, resolveInvitation, sendInvitationError } from "@/lib/invitation-server";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = (searchParams.get("token") || "").trim();
    if (!token) {
      return Response.json(
        { error: "invalid_request", message: "Invitation token is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    const db = getDb() || getFirebaseAdminDb();
    const result = await resolveInvitation({ db, token });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sendInvitationError(error);
  }
}

