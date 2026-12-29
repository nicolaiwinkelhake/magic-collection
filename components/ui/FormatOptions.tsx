import type { DeckFormat } from "@/lib/deckFormats";

/** <option>-Liste der Deck-Formate, gruppiert in „Mit Commander“ und „60 Karten“. */
export function FormatOptions({ formats }: { formats: DeckFormat[] }) {
  return (
    <>
      {[true, false].map((commander) => {
        const list = formats.filter((f) => f.commander === commander);
        return list.length ? (
          <optgroup key={String(commander)} label={commander ? "Mit Commander" : "60 Karten, ohne Commander"}>
            {list.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </optgroup>
        ) : null;
      })}
    </>
  );
}
