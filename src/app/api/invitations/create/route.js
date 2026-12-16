import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import {
  createInvitation,
  getDb,
  getGroupOrThrow,
  requireUser,
  sendInvitationError,
} from "@/lib/invitation-server";
import { getRequestOrigin } from "@/lib/invitations";

export async function POST(request) {
  try {
    const user = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const groupId = typeof body?.groupId === "string" ? body.groupId.trim() : "";
    const days = body?.days;
    const maxUses = body?.maxUses;
    if (!groupId) {
      return Response.json(
        { error: "invalid_request", message: "Group ID is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const db = getDb() || getFirebaseAdminDb();
    const group = await getGroupOrThrow(db, groupId);

    // Pull display name for audit.
    let profileName = "";
    try {
      const userSnap = await db.collection("users").doc(user.uid).get();
      profileName = userSnap.exists ? userSnap.data()?.displayName || "" : "";
    } catch {
      // non-fatal
    }

    const origin = getRequestOrigin(request);
    const result = await createInvitation({
      db,
      group,
      user: { uid: user.uid, name: profileName || user.name || "" },
      days,
      maxUses,
      origin,
    });

    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sendInvitationError(error);
  }
}

