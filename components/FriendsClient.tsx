"use client";

import { FriendInvites } from "@/components/FriendInvites";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { openRequests, uniqueFriends } from "@/lib/friends";
import { haptic } from "@/lib/haptics";

type FriendshipRow = {
  id: string;
  status: "pending" | "accepted";
  direction: "incoming" | "outgoing";
  other_user_id: string;
  other_user_email: string;
  created_at: string;
};

export function FriendsClient({
  friendships,
  sharedWith = [],
  initialCode = "",
}: {
  friendships: FriendshipRow[];
  sharedWith?: string[];
  /** aus einem Einladungslink (/friends?code=…) */
  initialCode?: string;
}) {
  const router = useRouter();

  async function toggleShare(friend: FriendshipRow, on: boolean) {
    if (on) {
      await fetch("/api/shares", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: friend.other_user_email }),
      });
    } else {
      await fetch("/api/shares", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ viewerId: friend.other_user_id }),
      });
    }
    router.refresh();
  }

  // jede Person nur einmal (Freundschaften stehen in beiden Richtungen)
  const accepted = uniqueFriends(friendships);
  const incoming = openRequests(friendships, "incoming");
  const outgoing = openRequests(friendships, "outgoing");

  async function respond(id: string, action: "accept" | "decline") {
    await fetch(`/api/friends/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    haptic(action === "accept" ? "success" : "tap");
    router.refresh();
  }

  return (
    <main className="page max-w-2xl">
      <PageHeader title="Freunde" subtitle="Freundschaften, Freigaben und Anfragen" />

      <FriendInvites initialCode={initialCode} />


      {incoming.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium text-zinc-300">Offene Anfragen an dich</h2>
          {incoming.map((f) => (
            <div
              key={f.id}
              className="surface rounded-xl flex items-center justify-between px-4 py-2"
            >
              <span>{f.other_user_email}</span>
              <div className="flex gap-2">
                <button
                  onClick={() => respond(f.id, "accept")}
                  className="text-emerald-400 hover:underline text-sm"
                >
                  Annehmen
                </button>
                <button
                  onClick={() => respond(f.id, "decline")}
                  className="text-red-400 hover:underline text-sm"
                >
                  Ablehnen
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {outgoing.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-medium text-zinc-300">Gesendete Anfragen</h2>
          {outgoing.map((f) => (
            <div
              key={f.id}
              className="surface rounded-xl flex items-center justify-between px-4 py-2 text-zinc-400"
            >
              <span>{f.other_user_email}</span>
              <span className="text-xs">Ausstehend</span>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="font-medium text-zinc-300">Deine Freunde</h2>
        {accepted.length === 0 ? (
          <p className="text-zinc-500 text-sm">
            Noch keine Freunde verbunden. Erzeuge oben einen Einladungscode und schick ihn deinem Freund.
          </p>
        ) : (
          accepted.map((f) => {
            const isShared = sharedWith.includes(f.other_user_id);
            return (
              <div
                key={f.id}
                className="surface rounded-xl flex items-center justify-between px-4 py-3"
              >
                <span>{f.other_user_email}</span>
                <button
                  onClick={() => toggleShare(f, !isShared)}
                  className={`hit relative text-xs rounded-full px-3 py-1 border transition ${
                    isShared
                      ? "bg-emerald-900/40 text-emerald-300 border-emerald-800"
                      : "bg-zinc-800 text-zinc-400 border-zinc-700 hover:border-zinc-500"
                  }`}
                >
                  {isShared ? "Sammlung geteilt ✓" : "Sammlung teilen"}
                </button>
              </div>
            );
          })
        )}
      </section>
    </main>
  );
}
