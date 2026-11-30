import { describe, expect, it } from "vitest";
import { roleTags } from "@/lib/roleTag";

describe("Rollen-Marke", () => {
  it("Rollen zuerst, höchstens zwei", () => {
    expect(roleTags(["ramp"], "Artifact")).toEqual({ labels: ["Ramp"], isRole: true });
    expect(roleTags(["removal", "draw", "wipe"], "Instant")).toEqual({ labels: ["Removal", "Kartenvorteil"], isRole: true });
  });
  it("ohne Rolle: Kartentyp (Vorderseite, Kreatur vor Artefakt)", () => {
    expect(roleTags([], "Artifact Creature — Construct")).toEqual({ labels: ["Kreatur"], isRole: false });
    expect(roleTags(undefined, "Legendary Enchantment — Saga // Enchantment Creature")).toEqual({ labels: ["Verzauberung"], isRole: false });
    expect(roleTags([], null)).toEqual({ labels: [], isRole: false });
  });
});
