import { describe, expect, it } from "vitest";
import { getDemoSnapshot } from "./demo";
import { resolveSnapshot } from "./cache";

describe("stale provider data", () => {
  it("marks a last-known snapshot stale when live sync fails", async () => {
    const lastKnown = { ...getDemoSnapshot(), syncedAt: "2026-08-17T10:00:00.000Z" };
    const result = await resolveSnapshot(async () => { throw new Error("offline"); }, lastKnown);
    expect(result.snapshot.stale).toBe(true);
    expect(result.warning).toContain(lastKnown.syncedAt);
  });

  it("does not guess when no prior snapshot exists", async () => {
    await expect(resolveSnapshot(async () => { throw new Error("offline"); })).rejects.toThrow("offline");
  });
});
