"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LoaderCircle,
  Lock,
  LogIn,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react";

import { auth } from "@/lib/firebase";

function formatDate(value) {
  if (!value) return "—";
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function InviteAcceptPageContent() {
  const params = useParams();
  const rawToken = params?.token;
  const token = typeof rawToken === "string" ? rawToken : Array.isArray(rawToken) ? rawToken[0] || "" : "";
  const router = useRouter();

  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);

  const [loading, setLoading] = useState(true);
  const [invitation, setInvitation] = useState(null);
  const [group, setGroup] = useState(null);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");

  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [acceptMessage, setAcceptMessage] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (current) => {
      setUser(current);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      setErrorCode("");
      try {
        const res = await fetch(`/api/invitations/resolve?token=${encodeURIComponent(token)}`, {
          method: "GET",
          headers: { "Cache-Control": "no-store" },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (!active) return;
          setError(data?.message || "This invitation is not available.");
          setErrorCode(data?.error || "");
          setInvitation(null);
          setGroup(null);
          return;
        }
        if (!active) return;
        setInvitation(data.invitation || null);
        setGroup(data.group || null);
      } catch {
        if (!active) return;
        setError("Unable to load this invitation. Please check your connection and try again.");
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) load();
    else {
      setLoading(false);
      setError("This invitation link is invalid.");
      setErrorCode("invalid_invitation");
    }
    return () => {
      active = false;
    };
  }, [token]);

  const redirectTarget = useMemo(() => `/invite/${encodeURIComponent(token)}`, [token]);

  async function handleAccept() {
    if (!user || !token || accepting) return;
    setAccepting(true);
    setError("");
    setErrorCode("");
    try {
      const idToken = await user.getIdToken();
      const res = await fetch("/api/invitations/accept", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ token }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message || "Unable to accept this invitation.");
        setErrorCode(data?.error || "");
        return;
      }
      setAccepted(true);
      setAcceptMessage(
        data?.alreadyMember
          ? "You are already a member of this group. Taking you to the group room..."
          : "Welcome to the group! Taking you to the group room..."
      );
      const targetGroupId = data?.groupId || group?.id;
      setTimeout(() => {
        if (targetGroupId) router.replace(`/prayer-space/${targetGroupId}`);
      }, 1200);
    } catch {
      setError("Unable to accept this invitation. Please try again.");
    } finally {
      setAccepting(false);
    }
  }

  const loginHref = `/login?next=${encodeURIComponent(redirectTarget)}`;
  const signupHref = `/signup?next=${encodeURIComponent(redirectTarget)}`;

  return (
    <main className="min-h-screen bg-[#fafbf9] px-4 py-8 sm:py-14">
      <div className="mx-auto w-full max-w-2xl">
        <div className="mb-6 flex items-center justify-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#064e3b] text-white shadow-sm">
            <ShieldCheck size={22} />
          </div>
          <div>
            <p className="font-[Manrope] text-lg font-bold tracking-tight text-[#173b30]">My Prayer Line</p>
            <p className="text-[11px] text-[#6d7f76]">Private prayer group invitation</p>
          </div>
        </div>

        <div className="overflow-hidden rounded-[28px] border border-[#e6ebe7] bg-white shadow-[0_10px_40px_rgba(6,78,59,0.06)]">
          <div className="border-b border-[#edf1ee] bg-gradient-to-br from-[#064e3b] via-[#0a5a46] to-[#1a7a5a] px-6 py-8 text-white sm:px-8">
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-100/90">You&apos;ve Been Invited</p>
            <h1 className="mt-3 font-[Manrope] text-2xl font-extrabold tracking-tight sm:text-3xl">
              Join a prayer community
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-emerald-50/90">
              You&apos;ve been invited to become part of this prayer community. Join fellow believers as we grow
              together through prayer, fellowship, and encouragement.
            </p>
          </div>

          <div className="px-6 py-6 sm:px-8 sm:py-8">
            {loading && (
              <div className="flex items-center justify-center gap-3 py-12 text-sm text-[#6d7f76]">
                <LoaderCircle size={20} className="animate-spin text-[#059669]" />
                Checking your invitation...
              </div>
            )}

            {!loading && error && !group && (
              <div className="rounded-2xl border border-red-100 bg-red-50 p-5">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                    <AlertCircle size={18} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-red-800">Invitation unavailable</h2>
                    <p className="mt-1 text-sm leading-6 text-red-700">{error}</p>
                    {errorCode === "invitation_expired" && (
                      <p className="mt-2 text-xs text-red-700/80">Ask the group owner to send you a new invitation link.</p>
                    )}
                    {errorCode === "invitation_revoked" && (
                      <p className="mt-2 text-xs text-red-700/80">If you think this is a mistake, please contact the group owner.</p>
                    )}
                    {errorCode === "invitation_used" && (
                      <p className="mt-2 text-xs text-red-700/80">Ask the group owner to send you a new invitation link.</p>
                    )}
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link
                    href="/"
                    className="inline-flex items-center rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#173b30] ring-1 ring-red-200 transition hover:bg-red-50"
                  >
                    Go to home
                  </Link>
                  <Link
                    href="/prayer-space"
                    className="inline-flex items-center rounded-xl bg-[#064e3b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#043c2d]"
                  >
                    Explore prayer groups
                  </Link>
                </div>
              </div>
            )}

            {!loading && group && (
              <>
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-[#e6ebe7] bg-[#f2f7f4]">
                    {group.image ? (
                      <img src={group.image} alt={group.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#059669]">
                        <Users size={30} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#edf7f2] px-2.5 py-1 text-[10px] font-bold text-[#1f6a50]">
                        <Lock size={11} />
                        Private prayer group
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                        <ShieldCheck size={11} />
                        Verified invitation
                      </span>
                    </div>
                    <h2 className="mt-3 font-[Manrope] text-2xl font-extrabold text-[#173b30]">{group.name}</h2>
                    <p className="mt-2 text-sm leading-6 text-[#5f7168]">
                      {group.description || "A private prayer community on My Prayer Line."}
                    </p>
                    <p className="mt-3 text-xs text-[#6d7f76]">
                      Invited by <span className="font-semibold text-[#173b30]">{group.ownerName || "Group owner"}</span>
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#edf1ee] bg-[#fbfdfb] p-4">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7a8a82]">Invitation validity</p>
                    <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#173b30]">
                      <Clock size={15} className="text-[#059669]" />
                      Expires {formatDate(invitation?.expiresAt)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#6d7f76]">{formatDateTime(invitation?.expiresAt)}</p>
                  </div>
                  <div className="rounded-2xl border border-[#edf1ee] bg-[#fbfdfb] p-4">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#7a8a82]">What happens next</p>
                    <p className="mt-2 text-sm leading-6 text-[#5f7168]">
                      Accepting this invitation will add you to the group as a member so you can join the conversation and prayer sessions.
                    </p>
                  </div>
                </div>

                {accepted && (
                  <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-800">
                    <CheckCircle2 size={20} className="mt-0.5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold">{acceptMessage}</p>
                    </div>
                  </div>
                )}

                {!accepted && error && (
                  <div className="mt-6 flex items-start gap-3 rounded-2xl border border-red-100 bg-red-50 p-4 text-red-700">
                    <AlertCircle size={18} className="mt-0.5 shrink-0" />
                    <p className="text-sm">{error}</p>
                  </div>
                )}

                {!accepted && (
                  <div className="mt-7 border-t border-[#edf1ee] pt-6">
                    {!authReady ? (
                      <div className="flex items-center gap-2 text-sm text-[#6d7f76]">
                        <LoaderCircle size={16} className="animate-spin" />
                        Checking your account...
                      </div>
                    ) : user ? (
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="text-xs text-[#6d7f76]">
                          Signed in as <span className="font-semibold text-[#173b30]">{user.displayName || user.email || "your account"}</span>
                        </div>
                        <button
                          onClick={handleAccept}
                          disabled={accepting}
                          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#064e3b] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#043c2d] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {accepting ? <LoaderCircle size={16} className="animate-spin" /> : <UserPlus size={16} />}
                          {accepting ? "Joining group..." : "Accept Invitation"}
                        </button>
                      </div>
                    ) : (
                      <div>
                        <p className="text-sm font-semibold text-[#173b30]">Sign in to accept this invitation</p>
                        <p className="mt-1 text-xs leading-5 text-[#6d7f76]">
                          You can sign in with your existing account or create a new one. We&apos;ll bring you back here to join the group.
                        </p>
                        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                          <Link
                            href={loginHref}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#064e3b] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#043c2d]"
                          >
                            <LogIn size={16} />
                            Sign in
                          </Link>
                          <Link
                            href={signupHref}
                            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#cfe3d8] bg-white px-5 py-3 text-sm font-bold text-[#064e3b] transition hover:bg-[#f4faf7]"
                          >
                            <UserPlus size={16} />
                            Create an account
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <p className="mt-6 text-center text-[11px] leading-5 text-[#7a8a82]">
          Private group invitations are secured and can be revoked by the group owner at any time.
        </p>
      </div>
    </main>
  );
}
export default function InviteAcceptPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#fafbf9] px-4 py-8 sm:py-14">
          <div className="mx-auto flex w-full max-w-2xl items-center justify-center gap-3 py-20 text-sm text-[#6d7f76]">
            <LoaderCircle size={20} className="animate-spin text-[#059669]" />
            Loading invitation...
          </div>
        </main>
      }
    >
      <InviteAcceptPageContent />
    </Suspense>
  );
}
