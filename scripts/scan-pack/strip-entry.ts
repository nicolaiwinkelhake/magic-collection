import { WHOLE_CARD, readStrip } from "@/lib/listIcon";
import { quantizeStrip } from "@/lib/scanPack";
// Ecke unten links („The List“-Symbol) mit genau dem Code der App → hex (Skala + Int8-Werte)
(window as unknown as { stripMany: (ids: string[]) => Promise<Array<string | null>> }).stripMany = async (ids) =>
  Promise.all(
    ids.map(async (id) => {
      try {
        const img = new Image();
        img.src = `/${id}.jpg`;
        await img.decode();
        const bytes = quantizeStrip(readStrip(img, img.naturalWidth, img.naturalHeight, WHOLE_CARD));
        return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      } catch {
        return null;
      }
    }),
  );
