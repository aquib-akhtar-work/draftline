# Fantrax Premier League Draft Assistant – Codex Build Brief

## 1. Mission

Build a small, polished web app for my private Fantrax Premier League draft league.

The first release must get me through the live snake draft. It must read the league's live Fantrax data through League Loom's MCP connection, track every pick, enforce my squad constraints, and recommend the best available player for my next pick.

The later release will become a weekly fantasy assistant that recommends lineups, waiver claims and trades using current fixtures, injuries, player form and the exact league scoring system. Design the first release so that this second phase can be added without rewriting the core data model.

The repository currently contains only `THE LEAGUE.md`. Read it before implementing anything. It is the source of truth for the league rules and scoring system.

## 2. League facts

- Sport: Premier League / EPL
- Platform: Fantrax
- Format: private head-to-head draft league
- Managers: 9
- Draft: 15-round snake draft
- My draft position: first
- My overall picks: 1, 18, 19, 36, 37, 54, 55, 72, 73, 90, 91, 108, 109, 126, 127
- Initial squad: exactly 15 players
- Initial positional requirement: 2 GK, 5 DEF, 5 MID, 3 FWD
- Weekly starting XI: exactly 1 GK, at least 3 DEF, at least 2 MID and at least 1 FWD; maximum 5 DEF, 5 MID and 3 FWD
- Four substitutes must be manually ranked each Gameweek
- The league uses custom scoring, including goals, assists, clean sheets, goals conceded, saves, tackles, interceptions and disciplinary deductions. Do not substitute standard FPL scoring.
- The playoffs begin in GW37 and the final is in GW38. Read `THE LEAGUE.md` for all details.

## 3. Non-negotiable safety and correctness rules

1. Never put Fantrax credentials, Secret IDs, connector tokens or session tokens in client-side JavaScript, local storage, URLs, analytics events or git.
2. Never ask for or store the user's Fantrax password. League Loom says its Fantrax connection uses a Secret ID and/or league URL, not the Fantrax password.
3. Treat League Loom and Fantrax as read-only integrations. The app must not submit picks, trades, waivers, lineup changes or other write actions.
4. The user must always confirm and make the actual selection in Fantrax.
5. Never recommend a player who has already been selected in the current draft.
6. Never silently use default FPL or default Fantrax scoring. Display the active scoring source and warn if the exact custom scoring cannot be retrieved.
7. If live data is stale, unavailable or contradictory, show a clear warning and fall back to the last known state. Never present guessed availability as fact.
8. Do not invent injury, fixture, price or projection data. Mark external research with its source and timestamp.

## 4. Recommended architecture

Use a simple full-stack TypeScript application unless the repository already establishes a different stack.

Preferred default:

- Next.js with TypeScript
- Server routes/actions for all League Loom MCP calls
- SQLite for local draft state, snapshots and user settings; use an ORM only if it improves clarity
- Tailwind or a similarly lightweight styling system
- Zod (or equivalent) for all external-data validation
- Vitest for unit tests and Playwright for the main draft flow

Keep provider access behind an interface so League Loom can later be replaced or supplemented:

```text
FantasyProvider
  - getLeagueInfo()
  - getDraftResults()
  - getRosters()
  - getAvailablePlayers()
  - getPlayerData(names or ids)
  - getStandings()
  - getMatchups(period)
```

Keep scoring behind a separate interface:

```text
ScoringEngine
  - calculatePlayerValue(player, context)
  - calculateProjectedWeeklyScore(player, fixtureContext)
  - explainRecommendation(player, alternatives)
```

## 5. League Loom MCP integration

League Loom documents a remote MCP endpoint at:

`https://leagueloom.com/mcp`

It advertises Fantrax support for EPL, private leagues, league info, rosters, standings, matchups, draft results, player reference, player availability and transactions.

Implement the integration on the server, never directly from the browser. Use the official MCP streamable HTTP transport or the currently documented transport from League Loom. Do not guess an authentication scheme.

The integration must:

- Provide a setup screen for the League Loom connection/configuration.
- Prefer a Fantrax league URL or league ID for this specific league.
- Request/select sport `EPL`.
- Keep any connector token in an encrypted server-side session or environment-backed secret store.
- Provide a health-check/test-connection action.
- Record the last successful sync time and source.
- Cache read responses briefly to avoid excessive calls, with an explicit Refresh button.
- Normalize League Loom responses into internal app types rather than coupling UI components to raw MCP JSON.
- Log only request type, duration, status and correlation ID; never log credentials, raw tokens or unnecessary league data.

Before coding against the MCP response shape, inspect the actual tool list and schemas returned by the endpoint. Do not hard-code the tool names solely from marketing pages. The implementation should discover or validate the available tools at startup and fail with a useful error if required capabilities are missing.

Required read capabilities for the draft MVP:

- League metadata and scoring settings
- League teams/managers
- Draft results, including round, overall pick, manager/team and player
- Player reference/name/position/team
- Availability/free-agent status
- Rosters, if available

If League Loom cannot expose the exact custom scoring categories, let the user confirm/import them from `THE LEAGUE.md` and clearly label the app's local scoring configuration as the active source.

## 6. Draft MVP user experience

### First-run setup

Create a setup wizard:

1. Confirm this is an EPL Fantrax league.
2. Configure League Loom connection.
3. Enter or paste the Fantrax league URL/ID if required.
4. Select the league if multiple leagues are returned.
5. Enter my manager/team identity and confirm draft position 1.
6. Confirm nine managers and 15 rounds.
7. Load and display the league scoring and roster rules from `THE LEAGUE.md` plus live league metadata.
8. Run a connection test and show a clear success/failure result.

Never force the user to paste a secret into a public form. Explain where the secret belongs and keep it server-side.

### Draft room

Build a single-screen draft dashboard optimized for a laptop, but responsive on mobile.

It should include:

- Current round and overall pick
- A snake-draft timeline showing all 135 picks
- My next pick highlighted
- Every completed pick with manager, round, overall number and player
- Available player table with search, filters and sorting
- Position filters: GK, DEF, MID, FWD
- Player status: available, drafted, rostered, uncertain/stale
- My current squad and remaining required slots
- A recommendation panel with first choice, fallback choices and explanation
- A visible “Refresh Fantrax data” control
- A manual correction/import option if the live draft feed is delayed
- A draft notes field
- Undo/redo for local manual corrections, without mutating Fantrax

The draft view must remain useful if League Loom is temporarily unavailable after the initial sync.

### Recommendation behavior

At each of my turns, show:

- Best pick now
- Two or three fallback picks
- Position and squad-balance impact
- Whether the player is a scarce position or a replaceable late-round option
- Reliability/playing-time notes when known
- A short scoring explanation using the custom league rules
- Data timestamp and source

For the first pick, the default recommendation should be Erling Haaland, but the recommendation engine must still validate current availability and any current status before displaying it.

Do not merely copy generic Fantrax rankings. The app should combine:

- Exact league scoring
- Position scarcity in a nine-manager, 15-round draft
- Expected playing time
- Attacking output
- Defensive actions for midfielders and defenders
- Clean-sheet/team-strength context
- Current external projections/ADP when available
- The fact that the user needs exactly 2 GK, 5 DEF, 5 MID and 3 FWD initially

Treat external rankings as supporting evidence, not as the source of truth.

## 7. Draft calculations

Implement and test these helpers:

- `getOverallPick(round, slot, managerCount)`
- `getManagerAtPick(overallPick, managerCount)`
- `getMyPicks(managerCount = 9, draftPosition = 1, rounds = 15)`
- `isSquadValid(squad, initialRules)`
- `remainingPositionRequirements(squad, initialRules)`
- `isPlayerAvailable(playerId, draftState)`
- `getCurrentDraftState(draftResults, manualCorrections)`
- `rankCandidates(candidates, squadState, scoringConfig, context)`

For nine managers, assert that my picks are:

`[1, 18, 19, 36, 37, 54, 55, 72, 73, 90, 91, 108, 109, 126, 127]`

The app must prevent a completed draft state from being marked valid unless the initial squad contains exactly 2 GK, 5 DEF, 5 MID and 3 FWD.

## 8. Data model

At minimum, define models for:

- User/team identity
- Connected provider configuration metadata (never raw secret in ordinary model output)
- League
- Manager/team
- Player
- Player availability snapshot
- Draft pick
- Draft session
- Squad snapshot
- Scoring configuration
- Recommendation
- External source citation/timestamp
- Weekly matchup/fixture context (for phase two)

Store provider IDs as strings. Do not assume EPL player IDs are numeric.

Draft picks should be idempotent: syncing the same Fantrax draft twice must not duplicate picks.

## 9. Phase-two extension: weekly AI assistant

Do not fully build this before the draft MVP works, but create the routes/types/interfaces needed for it.

Planned capabilities:

- Weekly lineup recommendation under the legal formation rules
- Bench priority ordering
- Fixture and opponent context
- Injury/suspension and predicted-start checks
- Waiver/free-agent report
- Trade targets and trade offers
- Head-to-head matchup strategy
- Playoff planning for GW36–38
- Explanation of every recommendation

The weekly assistant should use the same `FantasyProvider`, `ScoringEngine`, player model and recommendation model as the draft room. It must be able to explain uncertainty and identify when a recommendation depends on a predicted lineup.

## 10. Testing requirements

Write tests before calling the MVP complete.

Unit tests:

- Snake draft calculations for 2, 8, 9 and 16 managers
- Nine-manager pick list above
- Position-count validation
- Formation legality
- Duplicate-player prevention
- Draft-sync idempotency
- Stale-data handling
- Recommendation filtering when a player is already drafted
- Custom scoring examples copied from `THE LEAGUE.md`

Integration tests:

- League Loom MCP discovery/health check with mocked responses
- League info normalization
- Draft-result normalization
- Player availability normalization
- Failure when required MCP capability is absent

End-to-end test:

1. Complete setup with mocked League Loom data.
2. Load a nine-manager draft.
3. Confirm Haaland is recommended at pick 1 when available.
4. Mark picks as drafted.
5. Reach picks 18 and 19.
6. Confirm drafted players cannot be recommended.
7. Build a legal 15-player squad.
8. Confirm the app warns if the squad has the wrong positional composition.

## 11. Delivery expectations

Work in small, verifiable steps:

1. Inspect the repository and `THE LEAGUE.md`.
2. Scaffold the app and establish the data model.
3. Implement snake-draft and squad-rule logic with tests.
4. Implement League Loom MCP discovery, authentication/configuration and read-only normalization with mocked tests.
5. Build the draft dashboard with local/mock data first.
6. Connect the dashboard to League Loom.
7. Add recommendation explanations and source timestamps.
8. Run lint, typecheck, unit tests and the end-to-end test.
9. Document local setup, environment variables, connector setup, security assumptions and known limitations.

Do not claim the Fantrax connection works until a real connection test has succeeded. If the League Loom MCP contract cannot be called from the chosen stack, stop and document the exact blocker, then implement a clean provider adapter with a mock provider so the draft UI remains usable.

## 12. Definition of done for the first release

The MVP is complete only when I can:

- Start the app locally.
- Connect or configure League Loom without exposing credentials in the browser.
- Load my Fantrax EPL league and see the nine-manager draft state.
- See available and drafted players correctly.
- See my next pick and all future picks.
- Receive a custom-scoring-aware recommendation.
- Track my squad composition against 2 GK, 5 DEF, 5 MID and 3 FWD.
- Record a manual pick if the live feed is delayed.
- Never accidentally recommend or count a player twice.
- Finish with a legal 15-player squad.
- Run the test suite successfully.

After this MVP is stable, pause and ask before starting the weekly lineup/trade assistant phase.

