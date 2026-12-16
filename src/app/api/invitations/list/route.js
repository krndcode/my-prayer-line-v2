import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import {
  getDb,
  getGroupOrThrow,
  listOwnerInvitations,
  requireUser,
  sendInvitationError,
} from "@/lib/invitation-server";

export async function GET(request) {
  try {
    const user = await requireUser(request);
    const { searchParams } = new URL(request.url);
    const groupId = (searchParams.get("groupId") || "").trim();
    if (!groupId) {
      return Response.json(
        { error: "invalid_request", message: "Group ID is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    const db = getDb() || getFirebaseAdminDb();
    const group = await getGroupOrThrow(db, groupId);
    const invitations = await listOwnerInvitations({ db, group, uid: user.uid });
    return Response.json({ invitations }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sendInvitationError(error);
  }
}

