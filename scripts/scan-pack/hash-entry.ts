import { hashOf } from "@/lib/printHashClient";
(window as unknown as { hashMany: (ids: string[]) => Promise<Array<string | null>> }).hashMany = async (ids) =>
  Promise.all(
    ids.map(async (id) => {
      try {
        const img = new Image();
        img.src = `/${id}.jpg`;
        await img.decode();
        const h = hashOf(img, 0, 0, img.naturalWidth, img.naturalHeight);
        // 192 Bits → 24 Byte, hex
        let s = "";
        for (let i = 0; i < h.length; i += 8) {
          let b = 0;
          for (let j = 0; j < 8; j++) b = (b << 1) | h[i + j];
          s += b.toString(16).padStart(2, "0");
        }
        return s;
      } catch {
        return null;
      }
    }),
  );
