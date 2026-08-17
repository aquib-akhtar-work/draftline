import { describe, expect, it } from "vitest";
import { LOCAL_SCORING } from "./rules";
import { calculateScore } from "./scoring";

describe("custom scoring from THE LEAGUE.md", () => {
  it("scores a midfielder goal, assist, full appearance, tackles and interception", () => {
    expect(calculateScore("MID", { minutes: 90, goals: 1, assists: 1, tackles: 2, interceptions: 1 }, LOCAL_SCORING)).toBe(12.5);
  });

  it("scores goalkeeper saves and goals conceded at half points", () => {
    expect(calculateScore("GK", { minutes: 90, saves: 5, goalsConceded: 2 }, LOCAL_SCORING)).toBe(3.5);
  });

  it("applies discipline deductions", () => {
    expect(calculateScore("FWD", { minutes: 45, yellowCards: 1, redCards: 1 }, LOCAL_SCORING)).toBe(-3);
  });
});
