"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import type { Deck } from "@/lib/deckTypes";
import { ColorIdentity } from "@/components/ui/Mana";
import { PageHeader } from "@/components/ui/PageHeader";

// Scryfall liefert zu jedem Bild auch einen reinen Artwork-Ausschnitt.
const artCrop = (url: string) => url.replace("/normal/", "/art_crop/").replace("/large/", "/art_crop/");

export function DecksClient({ initialDecks, test = false }: { initialDecks: Deck[]; test?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [commanderName, setCommanderName] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Testdeck: Commander besitze ich → wie bei Decks in die Sammlung eintragen
  const [cmdrOwned, setCmdrOwned] = useState(true);
  const [formOpen, setFormOpen] = useState(initialDecks.length === 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await fetch("/api/decks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, commanderName, partnerName: partnerName.trim() || undefined, isTest: test || undefined, commanderToCollection: test ? cmdrOwned : undefined }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error);
      return;
    }

    // Zwischenspeicher der Seiten leeren (staleTimes): sonst zeigt die Liste
    // beim Zurückgehen noch bis zu 3 Minuten den alten Stand ohne das neue Deck.
    router.push(`/decks/${data.deck.id}`);
    router.refresh();
  }

  return (
    <main className="page">
      <PageHeader
        title={test ? "Testdecks" : "Decks"}
        subtitle={test ? `${initialDecks.length} ${initialDecks.length === 1 ? "Testdeck" : "Testdecks"} · zum Ausprobieren` : `${initialDecks.length} Commander-Decks`}
        actions={
          <button onClick={() => setFormOpen((v) => !v)} aria-expanded={formOpen} className="btn-primary rounded-full h-10">
            <span className="text-lg leading-none" aria-hidden>{formOpen ? "×" : "+"}</span>
            {test ? "Neues Testdeck" : "Neues Deck"}
          </button>
        }
      />

      {formOpen && (
        <form
          onSubmit={handleCreate}
          className="surface p-4 space-y-3"
        >
          <h2 className="font-medium">{test ? "Neues Testdeck anlegen" : "Neues Deck anlegen"}</h2>
          {test && (
            <p className="text-xs text-zinc-400">
              Testdecks funktionieren wie Decks. Ihre Karten sind in der Sammlung als „Test Deck …“ markiert – auch für Freunde, mit
              denen du deine Sammlung teilst. Karten, die du nicht hast, kommen nicht in die Sammlung.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <input
              placeholder="Deckname (z. B. 'Atraxa Superfriends')"
              aria-label="Deckname"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 outline-none focus:border-indigo-400/70"
            />
            <input
              placeholder="Commander (exakter Kartenname)"
              aria-label="Commander"
              value={commanderName}
              onChange={(e) => setCommanderName(e.target.value)}
              required
              className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 outline-none focus:border-indigo-400/70"
            />
            <input
              placeholder="Partner / Background (optional)"
              aria-label="Partner oder Background"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 outline-none focus:border-indigo-400/70"
            />
            {test && (
              <label className="flex items-start gap-2 text-sm cursor-pointer sm:col-span-2 lg:col-span-4">
                <input type="checkbox" checked={cmdrOwned} onChange={(e) => setCmdrOwned(e.target.checked)} className="rounded mt-0.5" />
                <span>
                  <span className="text-zinc-200">Commander besitze ich</span>
                  <span className="block text-xs text-zinc-500">
                    {cmdrOwned ? "Wird wie bei Decks in deine Sammlung eingetragen." : "Nur im Testdeck – deine Sammlung bleibt unverändert."}
                  </span>
                </span>
              </label>
            )}
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
            >
              {loading ? "Erstelle..." : test ? "Testdeck anlegen" : "Deck anlegen"}
            </button>
          </div>
          {error && <p className="text-red-400 text-sm">{error}</p>}
        </form>
      )}

      {initialDecks.length === 0 ? (
        <p className="text-zinc-500 text-center py-12">
          {test ? "Noch keine Testdecks angelegt." : "Noch keine Decks angelegt."}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {initialDecks.map((deck) => (
            <Link
              key={deck.id}
              href={`/decks/${deck.id}`}
              className="surface group relative block h-36 sm:h-44 overflow-hidden transition hover:border-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              {deck.commander_image_url && (
                <Image
                  src={artCrop(deck.commander_image_url)}
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                  className="object-cover object-[center_25%] transition duration-500 group-hover:scale-105"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-black/0" aria-hidden />
              <div className="absolute top-3 right-3 rounded-full bg-black/70 px-1.5 py-1">
                <ColorIdentity colors={deck.color_identity} />
              </div>
              <div className="absolute inset-x-0 bottom-0 p-4">
                <p className="font-semibold text-lg leading-tight truncate drop-shadow">{deck.name}</p>
                <p className="text-sm text-zinc-300 truncate">
                  {deck.commander_name}
                  {deck.partner_name && ` + ${deck.partner_name}`}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
