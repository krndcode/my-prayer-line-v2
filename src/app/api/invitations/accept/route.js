import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { acceptInvitation, getDb, requireUser, sendInvitationError } from "@/lib/invitation-server";

export async function POST(request) {
  try {
    const user = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    if (!token) {
      return Response.json(
        { error: "invalid_request", message: "Invitation token is required." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const db = getDb() || getFirebaseAdminDb();

    // Read profile for member display name/photo.
    let userProfile = null;
    try {
      const snap = await db.collection("users").doc(user.uid).get();
      userProfile = snap.exists ? snap.data() : null;
    } catch {
      // non-fatal
    }

    // Fallback to auth token claims.
    if (!userProfile) {
      userProfile = {
        displayName: user.name || user.email || "Community member",
        email: user.email || "",
        photoURL: user.picture || null,
      };
    } else {
      userProfile.displayName =
        userProfile.displayName || user.name || user.email || "Community member";
      userProfile.photoURL = userProfile.photoURL || user.picture || null;
    }

    const result = await acceptInvitation({ db, token, uid: user.uid, userProfile });

    // Best-effort notification on successful join.
    if (!result.alreadyMember) {
      try {
        const notificationRef = db
          .collection("users")
          .doc(user.uid)
          .collection("notifications")
          .doc(`${result.groupId}_group_joined`);
        await notificationRef.set({
          title: "You joined a prayer group",
          description: `You are now a member of "${result.groupName}".`,
          type: "group_joined",
          category: "Activity",
          groupId: result.groupId,
          sourceId: result.groupId,
          destination: `/prayer-space/${result.groupId}`,
          read: false,
          unread: true,
          createdAt: new Date(),
        }, { merge: false });
      } catch (notifyError) {
        console.warn("[invitations] join notification failed:", notifyError?.message || notifyError);
      }
    }

    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sendInvitationError(error);
  }
}

