import { describe, expect, it } from "vitest";
import { LOCAL_SCORING } from "./rules";
import {
  getCurrentDraftState,
  getManagerAtPick,
  getMyPicks,
  getOverallPick,
  isFormationLegal,
  isSquadValid,
  mergeDraftPicks,
  rankCandidates,
  remainingPositionRequirements,
} from "./draft";
import type { DraftPick, Player, Position } from "./types";

const player = (id: string, position: Position, projectedPoints = 100): Player => ({
  id,
  name: id,
  position,
  club: "TEST",
  availability: "available",
  projectedPoints,
  reliability: "high",
});

const pick = (overall: number, playerId = `p-${overall}`): DraftPick => ({
  id: `pick-${overall}`,
  overall,
  round: Math.ceil(overall / 9),
  managerId: "manager-1",
  playerId,
  playerName: playerId,
  position: "MID",
  source: "provider",
  recordedAt: "2026-08-17T10:00:00.000Z",
});

describe("snake draft", () => {
  it.each([2, 8, 9, 16])("maps picks and managers for %i managers", (managers) => {
    for (let round = 1; round <= 5; round += 1) {
      for (let slot = 1; slot <= managers; slot += 1) {
        expect(getManagerAtPick(getOverallPick(round, slot, managers), managers)).toBe(slot);
      }
    }
  });

  it("returns the exact nine-manager pick list", () => {
    expect(getMyPicks()).toEqual([1, 18, 19, 36, 37, 54, 55, 72, 73, 90, 91, 108, 109, 126, 127]);
  });
});

describe("squad rules", () => {
  const legal = [
    ...Array.from({ length: 2 }, (_, i) => player(`gk${i}`, "GK")),
    ...Array.from({ length: 5 }, (_, i) => player(`def${i}`, "DEF")),
    ...Array.from({ length: 5 }, (_, i) => player(`mid${i}`, "MID")),
    ...Array.from({ length: 3 }, (_, i) => player(`fwd${i}`, "FWD")),
  ];

  it("requires exactly 2/5/5/3", () => {
    expect(isSquadValid(legal)).toBe(true);
    expect(isSquadValid(legal.slice(0, 14))).toBe(false);
    expect(isSquadValid([...legal.slice(0, 14), player("extra", "MID")])).toBe(false);
  });

  it("reports remaining positions", () => {
    expect(remainingPositionRequirements([player("a", "GK"), player("b", "FWD")])).toEqual({
      GK: 1, DEF: 5, MID: 5, FWD: 2,
    });
  });

  it("validates weekly formations", () => {
    const starters = [
      player("gk", "GK"),
      ...Array.from({ length: 4 }, (_, i) => player(`d${i}`, "DEF")),
      ...Array.from({ length: 4 }, (_, i) => player(`m${i}`, "MID")),
      ...Array.from({ length: 2 }, (_, i) => player(`f${i}`, "FWD")),
    ];
    expect(isFormationLegal(starters)).toBe(true);
    expect(isFormationLegal(starters.slice(1))).toBe(false);
  });
});

describe("draft state", () => {
  it("is idempotent and rejects duplicate players", () => {
    const synced = mergeDraftPicks([pick(1)], [pick(1), pick(2)]);
    expect(synced).toHaveLength(2);
    expect(mergeDraftPicks(synced, [pick(1), pick(2)])).toHaveLength(2);
    expect(getCurrentDraftState([], [
      { action: "upsert", pick: pick(1, "same") },
      { action: "upsert", pick: pick(2, "same") },
    ])).toHaveLength(1);
  });

  it("never recommends a drafted player", () => {
    const candidates = [player("haaland", "FWD", 250), player("salah", "MID", 220)];
    const ranked = rankCandidates(candidates, [], LOCAL_SCORING, {
      currentOverallPick: 1,
      managers: 9,
      rounds: 15,
      dataTimestamp: "2026-08-17T10:00:00.000Z",
      source: "test",
    }, [pick(1, "haaland")]);
    expect(ranked.map((candidate) => candidate.player.id)).toEqual(["salah"]);
  });

  it("recommends available Haaland at pick one", () => {
    const ranked = rankCandidates(
      [player("haaland", "FWD", 230), player("salah", "MID", 240)],
      [],
      LOCAL_SCORING,
      { currentOverallPick: 1, managers: 9, rounds: 15, dataTimestamp: "now", source: "test" },
    );
    expect(ranked[0].player.id).toBe("haaland");
  });
});
