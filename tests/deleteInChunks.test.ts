import { describe, expect, it } from "vitest";
import { DELETE_CHUNK, deleteInChunks } from "@/lib/deleteInChunks";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i}`);

describe("deleteInChunks", () => {
  it("teilt große Auswahlen in Pakete und lässt keine ID aus", async () => {
    const calls: string[][] = [];
    const res = await deleteInChunks(ids(713), async (c) => (calls.push(c), { error: null }));
    expect(res).toEqual({ done: 713, error: null });
    expect(calls.every((c) => c.length <= DELETE_CHUNK)).toBe(true);
    expect(calls.flat()).toEqual(ids(713));
  });
  it("schickt doppelte IDs nur einmal", async () => {
    const calls: string[][] = [];
    const res = await deleteInChunks(["a", "a", "b"], async (c) => (calls.push(c), { error: null }));
    expect(res.done).toBe(2);
    expect(calls).toEqual([["a", "b"]]);
  });
  it("bricht beim Fehler ab und meldet, wie viel schon gelöscht ist", async () => {
    let n = 0;
    const res = await deleteInChunks(ids(500), async () => (++n === 2 ? { error: { message: "kaputt" } } : { error: null }));
    expect(res).toEqual({ done: DELETE_CHUNK, error: "kaputt" });
    expect(n).toBe(2);
  });
});
