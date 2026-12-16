import "server-only";

import { createHash, randomBytes } from "node:crypto";

export const INVITATION_COLLECTION = "groupInvitations";
export const DEFAULT_INVITE_DAYS = 7;
export const MAX_INVITE_DAYS = 30;
export const MAX_INVITE_USES = 100;

export function normalizeInviteToken(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function hashInviteToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

export function createInviteToken() {
  // 32 bytes = 256 bits of entropy, base64url for URL safety.
  return randomBytes(32).toString("base64url");
}

export function invitationDocIdForToken(token) {
  return hashInviteToken(token);
}

export function getInviteExpiryDate(days = DEFAULT_INVITE_DAYS, now = new Date()) {
  const safeDays = Math.min(MAX_INVITE_DAYS, Math.max(1, Number(days) || DEFAULT_INVITE_DAYS));
  return new Date(now.getTime() + safeDays * 24 * 60 * 60 * 1000);
}

export function toMillis(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function computeInvitationStatus(data, now = Date.now()) {
  const status = String(data?.status || "");
  if (status === "revoked") return "revoked";
  const expiresAt = toMillis(data?.expiresAt);
  if (expiresAt && expiresAt <= now) return "expired";
  const maxUses = Number(data?.maxUses || 0);
  const useCount = Number(data?.useCount || 0);
  if (maxUses > 0 && useCount >= maxUses) return "used";
  if (status === "active") return "active";
  if (expiresAt && expiresAt > now) return "active";
  return "expired";
}

export function isInvitationAcceptable(data, now = Date.now()) {
  return computeInvitationStatus(data, now) === "active";
}

export function sanitizeInvitationForOwner(doc) {
  const data = doc.data() || {};
  const status = computeInvitationStatus(data);
  return {
    id: doc.id,
    groupId: data.groupId || "",
    ownerId: data.ownerId || "",
    createdBy: data.createdBy || "",
    createdByName: data.createdByName || "",
    createdAt: data.createdAt || null,
    expiresAt: data.expiresAt || null,
    maxUses: Number(data.maxUses || 0),
    useCount: Number(data.useCount || 0),
    status,
    revokedAt: data.revokedAt || null,
    revokedBy: data.revokedBy || null,
  };
}

export function buildInviteLink(token, origin) {
  const base = String(origin || "").replace(/\/$/, "");
  return `${base}/invite/${encodeURIComponent(token)}`;
}

export function getRequestOrigin(request) {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const forwardedHost = request.headers.get("x-forwarded-host");
  if (forwardedProto && forwardedHost) return `${forwardedProto}://${forwardedHost}`;
  const host = request.headers.get("host");
  if (host) {
    const proto = host.includes("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
    return `${proto}://${host}`;
  }
  const url = new URL(request.url);
  return url.origin;
}
