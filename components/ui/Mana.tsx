// Farbige Mana-Pips (WUBRG) statt Buchstaben: für Filter, Manakosten in der
// Listenansicht und die Farbidentität von Decks.

import { MANA_BG, MANA_PATHS } from "@/lib/manaSymbols";

const COLOR_NAME: Record<string, string> = {
  W: "Weiß",
  U: "Blau",
  B: "Schwarz",
  R: "Rot",
  G: "Grün",
  C: "Farblos",
};

const DIMS = {
  xs: "w-3.5 h-3.5 text-[8px]",
  sm: "w-4 h-4 text-[9px]",
  md: "w-7 h-7 text-xs",
  lg: "w-6 h-6 text-[11px]",
} as const;

/**
 * Mana-Symbol wie auf den Karten: farbiger Kreis mit dem echten Symbol
 * (Sonne, Tropfen, Schädel, Feuer, Baum, Farblos-Raute). Hybrid zeigt beide
 * Farben geteilt, Phyrexia die Farbe; Zahlen/X einen grauen Kreis mit Zahl.
 */
export function ManaPip({
  symbol,
  size = "sm",
  title,
}: {
  symbol: string;
  size?: keyof typeof DIMS;
  title?: string;
}) {
  const s = symbol.toUpperCase();
  const parts = s.split("/").filter((x) => MANA_PATHS[x]);
  const main = parts[0];
  const hybrid = parts.length >= 2 && parts[0] !== parts[1];
  const background = hybrid
    ? `linear-gradient(135deg, ${MANA_BG[parts[0]]} 0 50%, ${MANA_BG[parts[1]]} 50% 100%)`
    : MANA_BG[main] ?? MANA_BG.C;
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none text-[#111] shadow-[0_1px_1px_rgba(0,0,0,0.5)] ${DIMS[size]}`}
      style={{ background }}
      title={title ?? COLOR_NAME[s] ?? s}
      aria-hidden={title ? undefined : true}
    >
      {main && !hybrid ? (
        <svg viewBox="0 0 32 32" className="w-[72%] h-[72%]" aria-hidden focusable="false">
          <path d={MANA_PATHS[main]} fill="#111" />
        </svg>
      ) : hybrid ? (
        <svg viewBox="0 0 32 32" className="w-[78%] h-[78%]" aria-hidden focusable="false">
          <g transform="translate(1 1) scale(0.5)"><path d={MANA_PATHS[parts[0]]} fill="#111" /></g>
          <g transform="translate(15 15) scale(0.5)"><path d={MANA_PATHS[parts[1]]} fill="#111" /></g>
        </svg>
      ) : (
        s.replace("/", "")
      )}
    </span>
  );
}

/** "{2}{W}{U/B}" → Pips. Generische Zahlen werden als graue Kreise gezeigt. */
export function ManaCost({ cost, size = "sm" }: { cost: string | null | undefined; size?: "xs" | "sm" }) {
  if (!cost) return null;
  const faces = cost.split(" // ")[0];
  const symbols = [...faces.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
  if (!symbols.length) return null;
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`Manakosten ${faces}`}>
      {symbols.map((sym, i) => (
        <ManaPip key={i} symbol={sym} size={size} />
      ))}
    </span>
  );
}

/** Farbidentität eines Decks; farblos zeigt einen grauen Pip. */
export function ColorIdentity({ colors, size = "sm" }: { colors: string[] | null | undefined; size?: "xs" | "sm" }) {
  const order = ["W", "U", "B", "R", "G"];
  const list = (colors ?? []).filter((c) => order.includes(c)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return (
    <span className="inline-flex items-center gap-0.5">
      {(list.length ? list : ["C"]).map((c) => (
        <ManaPip key={c} symbol={c} size={size} />
      ))}
    </span>
  );
}

/** Seltenheit als farbiger Punkt (wie das Set-Symbol-Farbschema). */
export function RarityDot({ rarity }: { rarity: string | null | undefined }) {
  const color =
    rarity === "mythic"
      ? "bg-orange-500"
      : rarity === "rare"
        ? "bg-amber-300"
        : rarity === "uncommon"
          ? "bg-slate-300"
          : "bg-zinc-600";
  return <span className={`inline-block w-2 h-2 rounded-full ${color}`} title={rarity ?? undefined} aria-hidden />;
}
