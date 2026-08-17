import { describe, expect, it } from "vitest";
import { normalizeDraftPick, normalizeLeague, normalizePlayer } from "./normalizers";

describe("provider normalization", () => {
  it("normalizes league ids as strings", () => {
    expect(normalizeLeague({ id: 42, name: "Test", teamCount: 9 }).id).toBe("42");
  });

  it("normalizes player positions and availability", () => {
    const player = normalizePlayer({ id: 9, name: "Player", position: "Forward", status: "Owned", club: "Club" });
    expect(player).toMatchObject({ id: "9", position: "FWD", availability: "rostered" });
  });

  it("creates a stable draft pick identity", () => {
    const pick = normalizeDraftPick({ overall: 1, round: 1, managerId: 2, playerId: 9, playerName: "Player", position: "F" });
    expect(pick.id).toBe("2:1:9");
  });
});
