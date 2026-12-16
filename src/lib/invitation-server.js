import "server-only";

import { FieldValue } from "firebase-admin/firestore";
import {
  FirebaseAdminConfigError,
  getFirebaseAdminAuth,
  getFirebaseAdminDb,
} from "@/lib/firebase-admin";
import {
  MAX_INVITE_DAYS,
  MAX_INVITE_USES,
  buildInviteLink,
  computeInvitationStatus,
  createInviteToken,
  getInviteExpiryDate,
  hashInviteToken,
  invitationDocIdForToken,
  normalizeInviteToken,
  sanitizeInvitationForOwner,
  INVITATION_COLLECTION,
} from "@/lib/invitations";

export class ApiError extends Error {
  constructor(code, status, publicMessage) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.publicMessage = publicMessage;
  }
}

class ServerConfigError extends Error {
  constructor(reason = "unknown") {
    super("Firebase Admin is not configured on the server");
    this.name = "ServerConfigError";
    this.reason = reason;
  }
}

function asServerConfigError(error) {
  return error instanceof FirebaseAdminConfigError
    ? new ServerConfigError(error.reason)
    : error;
}

export function sendInvitationError(error) {
  // Next.js uses special digest errors to bail out of prerendering / control
  // framework flow (e.g. NEXT_PRERENDER_INTERRUPTED, NEXT_HTTP_ERROR_FALLBACK).
  // These must not be converted into JSON responses.
  const digest = error && typeof error === "object" ? error.digest : null;
  if (typeof digest === "string" && digest.startsWith("NEXT_")) {
    throw error;
  }

  if (error instanceof ApiError) {
    return Response.json(
      { error: error.code, message: error.publicMessage },
      { status: error.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (error instanceof ServerConfigError || error instanceof FirebaseAdminConfigError) {
    console.error("[invitations] Server config error:", error.reason || error.message);
    return Response.json(
      { error: "server_not_configured", message: "Invitations are not available right now. Please try again later." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  const code = typeof error?.code === "string" ? error.code : "";
  if (code.startsWith("auth/")) {
    return Response.json(
      { error: "invalid_token", message: "Your session has expired. Please sign in again." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  console.error("[invitations] Unexpected error:", error);
  return Response.json(
    { error: "server_error", message: "Unable to complete the invitation request. Please try again." },
    { status: 500, headers: { "Cache-Control": "no-store" } }
  );
}

export function readBearerToken(headerValue) {
  if (typeof headerValue !== "string") return null;
  const match = headerValue.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function requireUser(request) {
  const token = readBearerToken(request.headers.get("authorization"));
  if (!token) {
    throw new ApiError("unauthorized", 401, "Please sign in to continue.");
  }
  try {
    return await getFirebaseAdminAuth().verifyIdToken(token);
  } catch (error) {
    throw asServerConfigError(error);
  }
}

export function getDb() {
  try {
    return getFirebaseAdminDb();
  } catch (error) {
    throw asServerConfigError(error);
  }
}

export async function getGroupOrThrow(db, groupId) {
  const snap = await db.collection("prayerGroups").doc(groupId).get();
  if (!snap.exists) {
    throw new ApiError("group_not_found", 404, "This prayer group could not be found.");
  }
  return { id: snap.id, ...snap.data() };
}

export function assertGroupOwner(group, uid) {
  if (!group || group.ownerId !== uid) {
    throw new ApiError("not_authorized", 403, "Only the group owner can manage invitations.");
  }
}

export function assertGroupInvitable(group) {
  if (group.privacy !== "Private") {
    throw new ApiError("not_private", 400, "Invitations are only available for private prayer groups.");
  }
  if (group.status !== "active" || group.approvalStatus !== "approved") {
    throw new ApiError("group_unavailable", 403, "This group is not available for invitations right now.");
  }
}

export async function createInvitation({ db, group, user, days, maxUses, origin }) {
  assertGroupOwner(group, user.uid);
  assertGroupInvitable(group);

  const safeDays = Math.min(MAX_INVITE_DAYS, Math.max(1, Number(days) || 7));
  const safeMaxUses = Math.min(MAX_INVITE_USES, Math.max(1, Number(maxUses) || 1));

  const token = createInviteToken();
  const tokenHash = hashInviteToken(token);
  const id = invitationDocIdForToken(token);
  const ref = db.collection(INVITATION_COLLECTION).doc(id);
  const expiresAt = getInviteExpiryDate(safeDays);

  // Raw token is NEVER stored. Only the hash is persisted. The token is
  // returned once to the owner in this response so they can copy/share it.
  const payload = {
    groupId: group.id,
    ownerId: group.ownerId,
    createdBy: user.uid,
    createdByName: user.name || group.ownerName || "Group owner",
    tokenHash,
    createdAt: FieldValue.serverTimestamp(),
    expiresAt,
    maxUses: safeMaxUses,
    useCount: 0,
    status: "active",
    revokedAt: null,
    revokedBy: null,
  };

  await ref.set(payload);
  const snap = await ref.get();
  return {
    invitation: sanitizeInvitationForOwner(snap),
    inviteLink: buildInviteLink(token, origin),
  };
}

export async function listOwnerInvitations({ db, group, uid }) {
  assertGroupOwner(group, uid);
  const snapshot = await db
    .collection(INVITATION_COLLECTION)
    .where("groupId", "==", group.id)
    .limit(50)
    .get();

  const items = snapshot.docs
    .map((doc) => sanitizeInvitationForOwner(doc))
    .sort((a, b) => {
      const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return tb - ta;
    });
  return items;
}

export async function revokeInvitation({ db, group, uid, invitationId }) {
  assertGroupOwner(group, uid);
  const ref = db.collection(INVITATION_COLLECTION).doc(invitationId);
  const snap = await ref.get();
  if (!snap.exists) throw new ApiError("not_found", 404, "Invitation not found.");
  const data = snap.data() || {};
  if (data.groupId !== group.id) throw new ApiError("not_found", 404, "Invitation not found.");
  if (data.status === "revoked") return sanitizeInvitationForOwner(snap);
  await ref.update({
    status: "revoked",
    revokedAt: FieldValue.serverTimestamp(),
    revokedBy: uid,
  });
  const updated = await ref.get();
  return sanitizeInvitationForOwner(updated);
}

export async function resolveInvitation({ db, token }) {
  const clean = normalizeInviteToken(token);
  if (!clean || clean.length < 20 || clean.length > 300) {
    throw new ApiError("invalid_invitation", 400, "This invitation link is invalid.");
  }
  const id = invitationDocIdForToken(clean);
  const ref = db.collection(INVITATION_COLLECTION).doc(id);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new ApiError("invalid_invitation", 404, "This invitation link is invalid or has been removed.");
  }
  const data = snap.data() || {};
  if (data.tokenHash !== hashInviteToken(clean)) {
    throw new ApiError("invalid_invitation", 404, "This invitation link is invalid.");
  }
  const status = computeInvitationStatus(data);
  if (status !== "active") {
    const messages = {
      revoked: "This invitation has been revoked by the group owner.",
      expired: "This invitation has expired.",
      used: "This invitation has reached its maximum number of uses.",
    };
    throw new ApiError(`invitation_${status}`, 410, messages[status] || "This invitation is no longer available.");
  }

  const groupSnap = await db.collection("prayerGroups").doc(data.groupId).get();
  if (!groupSnap.exists) {
    throw new ApiError("group_not_found", 404, "This prayer group could not be found.");
  }
  const group = groupSnap.data() || {};
  if (group.status !== "active" || group.approvalStatus !== "approved") {
    throw new ApiError("group_unavailable", 403, "This prayer group is not available right now.");
  }
  if (group.privacy !== "Private") {
    throw new ApiError("not_private", 400, "This invitation is not valid for this group.");
  }

  return {
    invitation: {
      id: snap.id,
      groupId: data.groupId,
      expiresAt: data.expiresAt || null,
      maxUses: Number(data.maxUses || 0),
      useCount: Number(data.useCount || 0),
      status,
    },
    group: {
      id: groupSnap.id,
      name: group.name || "Prayer Group",
      description: group.description || "",
      image: group.image || "",
      ownerName: group.ownerName || "Group owner",
      privacy: group.privacy,
    },
  };
}

export async function acceptInvitation({ db, token, uid, userProfile }) {
  const clean = normalizeInviteToken(token);
  if (!clean || clean.length < 20 || clean.length > 300) {
    throw new ApiError("invalid_invitation", 400, "This invitation link is invalid.");
  }
  const invitationId = invitationDocIdForToken(clean);
  const invitationRef = db.collection(INVITATION_COLLECTION).doc(invitationId);

  const result = await db.runTransaction(async (tx) => {
    const invSnap = await tx.get(invitationRef);
    if (!invSnap.exists) {
      throw new ApiError("invalid_invitation", 404, "This invitation link is invalid or has been removed.");
    }
    const inv = invSnap.data() || {};
    if (inv.tokenHash !== hashInviteToken(clean)) {
      throw new ApiError("invalid_invitation", 404, "This invitation link is invalid.");
    }

    const status = computeInvitationStatus(inv);
    if (status !== "active") {
      const messages = {
        revoked: "This invitation has been revoked by the group owner.",
        expired: "This invitation has expired.",
        used: "This invitation has reached its maximum number of uses.",
      };
      throw new ApiError(`invitation_${status}`, 410, messages[status] || "This invitation is no longer available.");
    }

    const groupRef = db.collection("prayerGroups").doc(inv.groupId);
    const memberRef = groupRef.collection("members").doc(uid);
    const membershipRef = db.collection("users").doc(uid).collection("groupMemberships").doc(inv.groupId);

    const [groupSnap, memberSnap, membershipSnap] = await Promise.all([
      tx.get(groupRef),
      tx.get(memberRef),
      tx.get(membershipRef),
    ]);

    if (!groupSnap.exists) {
      throw new ApiError("group_not_found", 404, "This prayer group could not be found.");
    }
    const group = groupSnap.data() || {};
    if (group.status !== "active" || group.approvalStatus !== "approved") {
      throw new ApiError("group_unavailable", 403, "This prayer group is not available right now.");
    }
    if (group.privacy !== "Private") {
      throw new ApiError("not_private", 400, "This invitation is not valid for this group.");
    }

    if (memberSnap.exists || membershipSnap.exists) {
      return { alreadyMember: true, groupId: inv.groupId, groupName: group.name || "Prayer Group" };
    }

    const maxUses = Number(inv.maxUses || 0);
    const useCount = Number(inv.useCount || 0);
    if (maxUses > 0 && useCount >= maxUses) {
      throw new ApiError("invitation_used", 410, "This invitation has reached its maximum number of uses.");
    }

    const memberLimit = Number(group.memberLimit || group.maxMembers || 0);
    const currentCount = Number(group.memberCount || 0);
    if (memberLimit > 0 && currentCount >= memberLimit) {
      throw new ApiError("group_full", 409, "This prayer group has reached its member limit.");
    }

    const displayName =
      userProfile?.displayName ||
      userProfile?.name ||
      userProfile?.email ||
      "Community member";
    const photoURL = userProfile?.photoURL || userProfile?.photoUrl || null;

    const memberData = {
      uid,
      displayName,
      role: "member",
      status: "active",
      joinedAt: FieldValue.serverTimestamp(),
      joinedVia: "invitation",
      invitationId,
      ...(photoURL ? { photoURL } : {}),
    };

    tx.set(memberRef, memberData);
    tx.set(membershipRef, {
      groupId: inv.groupId,
      groupName: group.name || "Prayer Group",
      role: "member",
      joinedAt: FieldValue.serverTimestamp(),
      joinedVia: "invitation",
      invitationId,
    });

    tx.update(invitationRef, {
      useCount: FieldValue.increment(1),
      lastUsedAt: FieldValue.serverTimestamp(),
      lastUsedBy: uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(groupRef, {
      memberCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return { alreadyMember: false, groupId: inv.groupId, groupName: group.name || "Prayer Group" };
  });

  return result;
}



