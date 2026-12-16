import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import {
  getDb,
  getGroupOrThrow,
  requireUser,
  revokeInvitation,
  sendInvitationError,
} from "@/lib/invitation-server";

export async function POST(request) {
  try {
    const user = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const groupId = typeof body?.groupId === "string" ? body.groupId.trim() : "";
    const invitationId = typeof body?.invitationId === "string" ? body.invitationId.trim() : "";
    if (!groupId || !invitationId) {
      return Response.json(
        { error: "invalid_request", message: "Group ID and invitation ID are required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    const db = getDb() || getFirebaseAdminDb();
    const group = await getGroupOrThrow(db, groupId);
    const invitation = await revokeInvitation({ db, group, uid: user.uid, invitationId });
    return Response.json({ invitation }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sendInvitationError(error);
  }
}

