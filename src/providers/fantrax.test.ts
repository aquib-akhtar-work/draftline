import { afterEach, describe, expect, it, vi } from "vitest";
import { FantraxClient, normalizeLeagueList, normalizeSnapshot } from "./fantrax";

afterEach(() => vi.unstubAllGlobals());

describe("Fantrax direct API", () => {
  it("sends the Secret ID in a POST body, never in the URL", async () => {
    const fetchMock = vi.fn(async (url: URL | string, init?: RequestInit) => {
      expect(String(url)).toBe("https://www.fantrax.com/fxea/general/getLeagues");
      expect(String(url)).not.toContain("secret-value");
      expect(JSON.parse(String(init?.body))).toEqual({ userSecretId: "secret-value" });
      return Response.json({ leagues: [{ leagueId: "league-1", leagueName: "My EPL", sport: "EPL" }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const leagues = await new FantraxClient("secret-value").getLeagues();
    expect(leagues[0]).toMatchObject({ id: "league-1", name: "My EPL", sport: "EPL" });
  });

  it("normalizes owned teams from the account league response", () => {
    expect(normalizeLeagueList({ leagues: [{ id: "l1", name: "League", teams: [{ id: "t1", name: "My Team" }] }] })[0])
      .toMatchObject({ id: "l1", ownedTeamIds: ["t1"], ownedTeamNames: ["My Team"] });
  });

  it("normalizes Fantrax's flat owned-team fields", () => {
    expect(normalizeLeagueList({ leagues: [{ leagueId: "l1", leagueName: "League", teamId: "t1", teamName: "My Team", sport: "EPL" }] })[0])
      .toMatchObject({ id: "l1", ownedTeamIds: ["t1"], ownedTeamNames: ["My Team"] });
  });

  it("joins the live playerInfo map to the public EPL player reference", () => {
    const snapshot = normalizeSnapshot(
      "l1",
      { leagueName: "League", teamInfo: { t1: { id: "t1", name: "My Team" }, t2: { id: "t2", name: "Other" } }, playerInfo: { p1: { eligiblePos: "F", status: "FA" } } },
      { currentDraftPicks: [{ round: 1, pick: 1, teamId: "t1" }, { round: 1, pick: 2, teamId: "t2" }] },
      { draftPicks: [] },
      ["t1"],
      { p1: { fantraxId: "p1", name: "Erling Haaland", team: "MCI", position: "F" } },
    );
    expect(snapshot.players[0]).toMatchObject({ id: "p1", name: "Erling Haaland", club: "MCI", position: "FWD" });
    expect(snapshot.draftOrder).toHaveLength(2);
    expect(snapshot.myTeamId).toBe("t1");
  });

  it("derives manager count, rounds, player pool and order from Fantrax", () => {
    const snapshot = normalizeSnapshot(
      "league-live",
      {
        leagueInfo: {
          leagueName: "Live EPL Draft",
          teamInfo: [
            { teamId: "t1", teamName: "First", ownerName: "Alice" },
            { teamId: "t2", teamName: "Second", ownerName: "Bob" },
            { teamId: "t3", teamName: "Third", ownerName: "Cara" },
          ],
          playerInfo: [
            { playerId: "p1", playerName: "Erling Haaland", position: "FWD", team: "MCI" },
            { playerId: "p2", playerName: "Example Mid", position: "MID", team: "ARS" },
          ],
        },
      },
      { draftPicks: [
        { overallPick: 1, round: 1, teamId: "t2" },
        { overallPick: 2, round: 1, teamId: "t1" },
        { overallPick: 3, round: 1, teamId: "t3" },
        { overallPick: 4, round: 2, teamId: "t3" },
        { overallPick: 5, round: 2, teamId: "t1" },
        { overallPick: 6, round: 2, teamId: "t2" },
      ] },
      { draftResults: [{ overallPick: 1, round: 1, teamId: "t2", playerId: "p1", playerName: "Erling Haaland", position: "FWD" }] },
      ["t1"],
    );
    expect(snapshot.league.managerCount).toBe(3);
    expect(snapshot.league.rounds).toBe(2);
    expect(snapshot.draftOrder.map((pick) => pick.teamId)).toEqual(["t2", "t1", "t3", "t3", "t1", "t2"]);
    expect(snapshot.myTeamId).toBe("t1");
    expect(snapshot.players).toHaveLength(2);
    expect(snapshot.players.find((player) => player.id === "p1")?.availability).toBe("drafted");
  });

  it("does not invent an order when Fantrax has not released one", () => {
    const snapshot = normalizeSnapshot("l1", { teams: [{ id: "t1", name: "One" }], players: [{ id: "p1", name: "Player", position: "MID" }] }, {}, {}, ["t1"]);
    expect(snapshot.draftOrder).toEqual([]);
    expect(snapshot.warnings.join(" ")).toContain("No order has been assumed");
  });
});
