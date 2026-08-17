"use client";

import { useEffect, useMemo, useState } from "react";
import type { AiRecommendationResult } from "@/ai/types";
import { mergeDraftPicks, nextOpenOverallPick, rankCandidates, remainingPositionRequirements } from "@/domain/draft";
import { INITIAL_SQUAD_RULES, LOCAL_SCORING } from "@/domain/rules";
import type { DraftPick, Player, Position } from "@/domain/types";
import type { FantraxLeagueSummary, FantraxSnapshot, PlannedDraftPick } from "@/providers/fantrax";
import { ArrowIcon, CheckIcon, LoomMark, RefreshIcon } from "./icons";

const POSITIONS: Position[] = ["GK", "DEF", "MID", "FWD"];

export function FantraxApp() {
  const [stage, setStage] = useState<"setup" | "draft">("setup");
  const [step, setStep] = useState(1);
  const [secretId, setSecretId] = useState("");
  const [leagues, setLeagues] = useState<FantraxLeagueSummary[]>([]);
  const [selectedLeagueId, setSelectedLeagueId] = useState("");
  const [snapshot, setSnapshot] = useState<FantraxSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [aiConnected, setAiConnected] = useState(false);
  const [openAiKey, setOpenAiKey] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");

  useEffect(() => {
    async function restore() {
      try {
        const response = await fetch("/api/fantrax/league", { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json() as { leagues?: FantraxLeagueSummary[]; snapshot?: FantraxSnapshot };
        setLeagues(data.leagues ?? []);
        if (data.snapshot) {
          setSnapshot(data.snapshot);
          setSelectedLeagueId(data.snapshot.league.id);
          setStep(3);
        } else if (data.leagues?.length) setStep(2);
        const aiResponse = await fetch("/api/openai/connection", { cache: "no-store" });
        if (aiResponse.ok) {
          const aiData = await aiResponse.json() as { connected?: boolean };
          setAiConnected(Boolean(aiData.connected));
        }
      } catch { /* First visit or expired server session. */ }
    }
    void restore();
  }, []);

  async function connect() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/fantrax/connect", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ secretId }),
      });
      const data = await response.json() as { connected: boolean; leagues?: FantraxLeagueSummary[]; error?: string };
      if (!response.ok || !data.connected) throw new Error(data.error ?? "Fantrax connection failed.");
      setSecretId("");
      setLeagues(data.leagues ?? []);
      setSelectedLeagueId(data.leagues?.length === 1 ? data.leagues[0].id : "");
      setStep(2);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Fantrax connection failed.");
    } finally { setBusy(false); }
  }

  async function loadLeague() {
    if (!selectedLeagueId) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/fantrax/league", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leagueId: selectedLeagueId }),
      });
      const data = await response.json() as { connected: boolean; snapshot?: FantraxSnapshot; error?: string };
      if (!response.ok || !data.snapshot) throw new Error(data.error ?? "Could not load that Fantrax league.");
      setSnapshot(data.snapshot);
      setStep(3);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load that Fantrax league.");
    } finally { setBusy(false); }
  }

  async function disconnect() {
    await fetch("/api/openai/connection", { method: "DELETE" });
    await fetch("/api/fantrax/league", { method: "DELETE" });
    setAiConnected(false);
    setSnapshot(null);
    setLeagues([]);
    setSelectedLeagueId("");
    setStep(1);
    setStage("setup");
  }

  async function connectOpenAI() {
    setAiBusy(true);
    setAiError("");
    try {
      const response = await fetch("/api/openai/connection", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey: openAiKey }),
      });
      const data = await response.json() as { connected?: boolean; error?: string };
      if (!response.ok || !data.connected) throw new Error(data.error ?? "OpenAI connection failed.");
      setOpenAiKey("");
      setAiConnected(true);
    } catch (caught) {
      setAiError(caught instanceof Error ? caught.message : "OpenAI connection failed.");
    } finally { setAiBusy(false); }
  }

  async function disconnectOpenAI() {
    setAiBusy(true);
    await fetch("/api/openai/connection", { method: "DELETE" });
    setAiConnected(false);
    setOpenAiKey("");
    setAiError("");
    setAiBusy(false);
  }

  if (stage === "draft" && snapshot) {
    return <ConnectedDraftRoom initialSnapshot={snapshot} aiConnected={aiConnected} onSetup={() => setStage("setup")} onDisconnect={disconnect} />;
  }

  return (
    <main className="setup-shell">
      <div className="setup-glow" />
      <header className="setup-header"><Brand /><span className="eyebrow"><span className="live-dot" /> Direct Fantrax connection</span></header>
      <section className="setup-grid">
        <aside className="setup-intro">
          <p className="kicker">Your league is the source of truth</p>
          <h1>Connect once.<br /><em>Draft live.</em></h1>
          <p className="lede">Draftline reads teams, players, draft order and results directly from Fantrax’s official beta REST API.</p>
          <div className="fact-row">
            <div><strong>Live</strong><span>draft results</span></div>
            <div><strong>Auto</strong><span>league shape</span></div>
            <div><strong>0</strong><span>env secrets</span></div>
          </div>
          <div className="security-note"><span className="shield">✓</span><p><strong>Encrypted server session</strong><br />The Secret ID is never saved in browser storage or returned to the page.</p></div>
        </aside>

        <div className="setup-card fantrax-setup-card">
          <div className="stepper" aria-label="Setup progress">
            {[1, 2, 3].map((number) => <div className={`step ${number === step ? "active" : ""} ${number < step ? "done" : ""}`} key={number}><span>{number < step ? <CheckIcon /> : number}</span><small>{number === 1 ? "Connect" : number === 2 ? "League" : "Confirm"}</small></div>)}
          </div>

          {step === 1 && <div className="setup-content">
            <p className="card-kicker">Step 1 of 3</p>
            <h2>Connect your Fantrax account</h2>
            <p className="muted">In Fantrax, go to <strong>Home → Profile → Information</strong>. Copy the <strong>Secret ID</strong> shown to the right of your username. It is not the league ID from your league URL.</p>
            <div className="connector-box"><span className="fantrax-logo">F</span><div><strong>Fantrax REST API</strong><span>Official API · v1.3 beta</span></div><span className="connection-badge">Read only</span></div>
            <label className="field-label" htmlFor="secret-id">Fantrax Secret ID <span>encrypted on this server</span></label>
            <input id="secret-id" className="text-field secret-field" type="password" autoComplete="off" spellCheck={false} value={secretId} onChange={(event) => setSecretId(event.target.value)} placeholder="Secret ID — not your league ID" onKeyDown={(event) => { if (event.key === "Enter" && secretId) void connect(); }} />
            <p className="credential-note">Never enter your Fantrax password. Draftline sends this ID to Fantrax once to discover your leagues.</p>
            {error && <ErrorBox message={error} />}
            <button className="primary-button" disabled={!secretId || busy} onClick={() => void connect()}>{busy ? "Connecting…" : "Connect to Fantrax"} {!busy && <ArrowIcon />}</button>
            <a className="setup-link" href="https://www.fantrax.com/developer" target="_blank" rel="noreferrer">View Fantrax API documentation ↗</a>
          </div>}

          {step === 2 && <div className="setup-content">
            <p className="card-kicker">Step 2 of 3</p>
            <h2>Select your EPL league</h2>
            <p className="muted">These leagues came directly from Fantrax. No manager count, team names or draft settings have been assumed.</p>
            <div className="league-options">
              {leagues.map((league) => <button key={league.id} className={selectedLeagueId === league.id ? "selected" : ""} onClick={() => setSelectedLeagueId(league.id)}><span className="fantrax-logo small">F</span><span><strong>{league.name}</strong><small>{league.sport} · {league.ownedTeamNames.join(", ") || "Connected league"}</small></span><i>{selectedLeagueId === league.id ? "✓" : ""}</i></button>)}
            </div>
            {error && <ErrorBox message={error} />}
            <button className="primary-button" disabled={!selectedLeagueId || busy} onClick={() => void loadLeague()}>{busy ? "Reading league…" : "Load league data"} {!busy && <ArrowIcon />}</button>
            <button className="text-button" onClick={() => setStep(1)}>Use a different Secret ID</button>
          </div>}

          {step === 3 && snapshot && <div className="setup-content">
            <p className="card-kicker">Step 3 of 3</p>
            <h2>League detected</h2>
            <p className="muted">Review what Fantrax returned. Draftline will use these live values everywhere in the draft room.</p>
            <div className="rules-panel derived-rules">
              <Rule label="League" value={snapshot.league.name} />
              <Rule label="Managers" value={snapshot.managers.length ? `${snapshot.managers.length} detected` : "Not returned"} accent={snapshot.managers.length > 0} />
              <Rule label="Draft order" value={snapshot.draftOrder.length ? `${snapshot.draftOrder.length} scheduled picks` : "Not released by Fantrax"} accent={snapshot.draftOrder.length > 0} />
              <Rule label="Player pool" value={snapshot.players.length ? `${snapshot.players.length} players` : "Not returned"} accent={snapshot.players.length > 0} />
              <Rule label="Your team" value={snapshot.managers.find((manager) => manager.id === snapshot.myTeamId)?.teamName ?? "Could not identify"} />
              <Rule label="Scoring" value="THE LEAGUE.md custom rules active" accent />
            </div>
            {snapshot.warnings.map((warning) => <ErrorBox key={warning} message={warning} warning />)}
            <div className="ai-setup-box">
              <div className="ai-setup-heading">
                <div><span className="ai-mark">AI</span><strong>AI draft analyst</strong></div>
                <span className={aiConnected ? "ai-status connected" : "ai-status"}>{aiConnected ? "GPT-5.6 Sol connected" : "Optional"}</span>
              </div>
              {aiConnected ? (
                <>
                  <p>Sol can use the live league, exact rules, every completed pick, the remaining player pool and current web research when your team is on the clock.</p>
                  <button className="text-button danger-text ai-disconnect" disabled={aiBusy} onClick={() => void disconnectOpenAI()}>Disconnect and erase OpenAI key</button>
                </>
              ) : (
                <>
                  <p>Connect an OpenAI Platform API key to enable live Sol recommendations. ChatGPT subscriptions cannot authorise this app; API usage is billed separately. The key is encrypted on this server and never returned to the page.</p>
                  <label className="field-label" htmlFor="openai-key">OpenAI API key <span>stored encrypted</span></label>
                  <input id="openai-key" className="text-field secret-field" type="password" autoComplete="off" spellCheck={false} value={openAiKey} onChange={(event) => setOpenAiKey(event.target.value)} placeholder="sk-..." onKeyDown={(event) => { if (event.key === "Enter" && openAiKey) void connectOpenAI(); }} />
                  {aiError && <ErrorBox message={aiError} />}
                  <button className="secondary-button ai-connect-button" disabled={!openAiKey || aiBusy} onClick={() => void connectOpenAI()}>{aiBusy ? "Checking key..." : "Connect OpenAI API"}</button>
                  <a className="setup-link" href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">Create an API key on OpenAI Platform ↗</a>
                  <small className="ai-test-note">Test mode remains available without a key and never calls OpenAI.</small>
                </>
              )}
            </div>
            <button className="primary-button" disabled={!canEnterDraft(snapshot)} onClick={() => setStage("draft")}>Enter live draft room <ArrowIcon /></button>
            {!canEnterDraft(snapshot) && <p className="credential-note">Fantrax must return teams, players and a draft order before the live room can start.</p>}
            <button className="text-button" onClick={() => setStep(2)}>Choose another league</button>
            <button className="text-button danger-text" onClick={() => void disconnect()}>Disconnect Fantrax</button>
          </div>}
        </div>
      </section>
    </main>
  );
}

function ConnectedDraftRoom({ initialSnapshot, aiConnected, onSetup, onDisconnect }: { initialSnapshot: FantraxSnapshot; aiConnected: boolean; onSetup: () => void; onDisconnect: () => Promise<void> }) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [manualPicks, setManualPicks] = useState<DraftPick[]>([]);
  const [history, setHistory] = useState<DraftPick[][]>([]);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState<Position | "ALL">("ALL");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [notes, setNotes] = useState("");
  const [testMode, setTestMode] = useState(false);
  const [askingAi, setAskingAi] = useState(false);
  const [aiResult, setAiResult] = useState<AiRecommendationResult | null>(null);
  const [aiDraftError, setAiDraftError] = useState("");

  const picks = useMemo(() => mergeDraftPicks(snapshot.picks, manualPicks), [snapshot.picks, manualPicks]);
  const draftedIds = useMemo(() => new Set(picks.map((pick) => pick.playerId)), [picks]);
  const totalPicks = snapshot.draftOrder.at(-1)?.overall ?? 0;
  const currentOverall = nextOpenOverallPick(picks, totalPicks);
  const currentPlan = snapshot.draftOrder.find((pick) => pick.overall === currentOverall);
  const isMyTurn = currentPlan?.teamId === snapshot.myTeamId;
  const nextMyPick = snapshot.draftOrder.find((pick) => pick.overall >= currentOverall && pick.teamId === snapshot.myTeamId);
  const mySquad = snapshot.players.filter((player) => picks.some((pick) => pick.managerId === snapshot.myTeamId && pick.playerId === player.id));
  const remaining = remainingPositionRequirements(mySquad);
  const ranked = rankCandidates(snapshot.players, mySquad, LOCAL_SCORING, {
    currentOverallPick: currentOverall,
    managers: snapshot.managers.length,
    rounds: snapshot.league.rounds,
    dataTimestamp: snapshot.syncedAt,
    source: snapshot.source,
  }, picks);
  const visiblePlayers = snapshot.players
    .filter((player) => !draftedIds.has(player.id) && player.availability !== "rostered")
    .filter((player) => position === "ALL" || player.position === position)
    .filter((player) => `${player.name} ${player.club}`.toLowerCase().includes(query.toLowerCase()));

  function logPick(player: Player) {
    if (!currentPlan || draftedIds.has(player.id)) return;
    setHistory((items) => [...items, manualPicks]);
    setManualPicks((items) => [...items, {
      id: `manual:${snapshot.league.id}:${currentOverall}:${player.id}`,
      overall: currentOverall,
      round: currentPlan.round,
      managerId: currentPlan.teamId,
      playerId: player.id,
      playerName: player.name,
      position: player.position,
      source: "manual",
      recordedAt: new Date().toISOString(),
    }]);
    setAiResult(null);
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    setManualPicks(previous);
    setHistory((items) => items.slice(0, -1));
    setAiResult(null);
  }

  async function askAi() {
    setAskingAi(true);
    setAiDraftError("");
    setAiResult(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 85_000);
    try {
      const response = await fetch("/api/ai/recommend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ testMode, manualPicks }),
        signal: controller.signal,
      });
      const body = await response.text();
      let data: (AiRecommendationResult & { error?: string }) | null = null;
      if (body) {
        try { data = JSON.parse(body) as AiRecommendationResult & { error?: string }; }
        catch { /* Handled below with a readable HTTP error. */ }
      }
      if (!data) throw new Error(`The recommendation server returned HTTP ${response.status} without details. Please retry.`);
      if (!response.ok || data.error) throw new Error(data.error ?? "AI recommendation failed.");
      setAiResult(data);
    } catch (caught) {
      const message = caught instanceof DOMException && caught.name === "AbortError"
        ? "Sol took too long to answer. The request was stopped; please retry."
        : caught instanceof Error ? caught.message : "AI recommendation failed.";
      setAiDraftError(message);
    } finally {
      window.clearTimeout(timer);
      setAskingAi(false);
    }
  }

  async function refresh() {
    setRefreshing(true);
    setRefreshError("");
    try {
      const response = await fetch("/api/fantrax/league", { cache: "no-store" });
      const data = await response.json() as { snapshot?: FantraxSnapshot; error?: string };
      if (!response.ok || !data.snapshot) throw new Error(data.error ?? "Fantrax refresh failed.");
      const liveOveralls = new Set(data.snapshot.picks.map((pick) => pick.overall));
      const livePlayers = new Set(data.snapshot.picks.map((pick) => pick.playerId));
      setManualPicks((items) => items.filter((pick) => !liveOveralls.has(pick.overall) && !livePlayers.has(pick.playerId)));
      setSnapshot(data.snapshot);
      setAiResult(null);
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : "Refresh failed. Showing the last successful state.");
    } finally { setRefreshing(false); }
  }

  return <main className="draft-shell">
    <header className="draft-header"><Brand /><div className="league-title"><span>Live Fantrax league</span><strong>{snapshot.league.name} <b>·</b> {snapshot.managers.length} managers</strong></div><div className="header-actions"><span className="source-pill live-source"><i /> Direct Fantrax</span><button className="icon-text-button" onClick={onSetup}>Setup</button><button className="refresh-button" onClick={() => void refresh()} disabled={refreshing}><RefreshIcon className={refreshing ? "spin" : ""} /><span>{refreshing ? "Refreshing…" : "Refresh Fantrax"}</span></button></div></header>
    {refreshError && <div className="status-banner"><span>!</span><p><strong>Live refresh failed</strong> · {refreshError} Last successful state remains on screen.</p></div>}
    <section className="draft-overview">
      <div className="on-clock"><span className="round-pill">Round {currentPlan?.round ?? snapshot.league.rounds}</span><div><small>{currentPlan ? `ON THE CLOCK · PICK ${currentOverall}` : "DRAFT STATUS"}</small><h1>{currentPlan?.teamName ?? "Draft complete"}</h1></div><span className="live-sync">Synced {formatTime(snapshot.syncedAt)}</span></div>
      <div className="next-pick-card"><span>Your next pick</span><strong>{nextMyPick ? `#${nextMyPick.overall}` : "—"}</strong><small>{nextMyPick ? `${Math.max(0, nextMyPick.overall - currentOverall)} picks away` : "No future pick"}</small></div>
      <div className="squad-mini"><span>Squad</span><strong>{mySquad.length}<small>/15</small></strong><div className="mini-bar"><i style={{ width: `${Math.min(100, (mySquad.length / 15) * 100)}%` }} /></div></div>
    </section>

    <LiveTimeline order={snapshot.draftOrder} picks={picks} currentOverall={currentOverall} myTeamId={snapshot.myTeamId} />

    <section className="dashboard-grid">
      <div className="players-panel panel">
        <div className="panel-heading"><div><p className="card-kicker">Fantrax player pool</p><h2>Available players <span>{visiblePlayers.length}</span></h2></div><div className="panel-tools"><button disabled={!history.length} onClick={undo}>↶ Undo manual pick</button></div></div>
        <div className="filters"><label className="search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search player or club" /></label><div className="position-tabs">{(["ALL", ...POSITIONS] as const).map((item) => <button key={item} className={position === item ? "active" : ""} onClick={() => setPosition(item)}>{item === "ALL" ? "All" : item}</button>)}</div></div>
        <div className="table-wrap"><table className="player-table"><thead><tr><th>RK</th><th>Player</th><th>Pos</th><th>Fantrax value</th><th>Status</th><th /></tr></thead><tbody>{visiblePlayers.map((player, index) => {
          const recommended = ranked[0]?.player.id === player.id;
          return <tr key={player.id} className={recommended ? "recommended-row" : ""}><td className="rank-cell">{index + 1}</td><td><div className={`player-avatar ${player.position.toLowerCase()}`}>{initials(player.name)}</div><div className="player-name"><strong>{player.name}</strong><span>{player.club}{recommended ? " · Best fit now" : ""}</span></div></td><td><PositionBadge position={player.position} /></td><td><strong>{player.projectedPoints ?? "—"}</strong></td><td><span className="availability"><i />Available</span></td><td><button className="draft-button" disabled={!currentPlan} onClick={() => logPick(player)}>Log pick</button></td></tr>;
        })}</tbody></table></div>
      </div>

      <aside className="side-column">
        <AiAdvisorCard
          connected={aiConnected}
          isMyTurn={isMyTurn}
          currentOverall={currentOverall}
          testMode={testMode}
          setTestMode={(enabled) => { setTestMode(enabled); setAiResult(null); setAiDraftError(""); }}
          busy={askingAi}
          error={aiDraftError}
          result={aiResult}
          onAsk={() => void askAi()}
          onSetup={onSetup}
          onLog={(playerId) => {
            const player = snapshot.players.find((item) => item.id === playerId);
            if (player) logPick(player);
          }}
        />
        <div className="recommendation-card panel"><div className="recommendation-top"><div><p className="card-kicker light">Custom scoring model</p><h2>Best pick now</h2></div><span className="confidence">Live pool</span></div>{ranked[0] ? <><div className="hero-player"><div className={`hero-avatar ${ranked[0].player.position.toLowerCase()}`}>{initials(ranked[0].player.name)}</div><div><span><PositionBadge position={ranked[0].player.position} /> {ranked[0].player.club}</span><h3>{ranked[0].player.name}</h3><p>Available in latest Fantrax sync</p></div></div><p className="recommendation-reason">{ranked[0].reason}</p><div className="impact-line"><span>Squad impact</span><strong>{ranked[0].squadImpact}</strong></div><button className="recommend-button" disabled={!currentPlan} onClick={() => logPick(ranked[0].player)}>Log at #{currentOverall} <ArrowIcon /></button><div className="fallbacks"><span>Fallback board</span>{ranked.slice(1, 4).map((item, index) => <button key={item.player.id} onClick={() => logPick(item.player)}><b>{index + 2}</b><span>{item.player.name}<small>{item.player.position} · {item.player.club}</small></span><strong>→</strong></button>)}</div></> : <p className="empty-state">No eligible available player was returned by Fantrax.</p>}<div className="source-line"><span>i</span> Fantrax availability · THE LEAGUE.md scoring · {formatTime(snapshot.syncedAt)}</div></div>
        <div className="squad-card panel"><div className="panel-heading compact"><div><p className="card-kicker">Composition</p><h2>My squad</h2></div><strong>{mySquad.length}<span>/15</span></strong></div><div className="position-needs">{POSITIONS.map((pos) => { const count = mySquad.filter((player) => player.position === pos).length; const target = INITIAL_SQUAD_RULES.positions[pos]; return <div key={pos}><PositionBadge position={pos} /><div><span>{count} of {target}</span><i><b style={{ width: `${Math.min(100, count / target * 100)}%` }} /></i></div><strong>{remaining[pos]} left</strong></div>; })}</div><p className="squad-rule"><span>✓</span> Draft requirement: 2 GK · 5 DEF · 5 MID · 3 FWD</p></div>
        <div className="notes-card panel"><div className="panel-heading compact"><div><p className="card-kicker">Private</p><h2>Draft notes</h2></div><span>{notes.length}/500</span></div><textarea value={notes} maxLength={500} onChange={(event) => setNotes(event.target.value)} placeholder="Targets, runs, players to avoid…" /><small>Saved only for this open session</small></div>
        <button className="disconnect-button" onClick={() => void onDisconnect()}>Disconnect and erase Fantrax credential</button>
      </aside>
    </section>
    <footer className="draft-footer"><span>Custom scoring active · THE LEAGUE.md</span><span>{snapshot.source} · {formatTime(snapshot.syncedAt)}</span></footer>
  </main>;
}

function AiAdvisorCard({
  connected, isMyTurn, currentOverall, testMode, setTestMode, busy, error, result, onAsk, onSetup, onLog,
}: {
  connected: boolean;
  isMyTurn: boolean;
  currentOverall: number;
  testMode: boolean;
  setTestMode: (enabled: boolean) => void;
  busy: boolean;
  error: string;
  result: AiRecommendationResult | null;
  onAsk: () => void;
  onSetup: () => void;
  onLog: (playerId: string) => void;
}) {
  const disabled = busy || (!testMode && (!connected || !isMyTurn));
  const helper = testMode
    ? "No-cost rehearsal: fresh Fantrax data, no OpenAI call and no web search."
    : !connected
      ? "Connect an OpenAI API key in setup to enable Sol."
      : isMyTurn
        ? `Your team is on the clock at #${currentOverall}. Sol will refresh Fantrax and research the web.`
        : "Live Ask Sol unlocks when your team is on the clock.";

  return <div className="ai-advisor-card panel">
    <div className="ai-advisor-top">
      <div><p className="card-kicker light">GPT-5.6 Sol + live league</p><h2>Ask AI</h2></div>
      <span className={testMode ? "ai-mode test" : "ai-mode"}>{testMode ? "Test mode" : "Live AI"}</span>
    </div>
    <label className="test-toggle">
      <input type="checkbox" checked={testMode} onChange={(event) => setTestMode(event.target.checked)} />
      <span aria-hidden="true"><i /></span>
      <div><strong>Test mode</strong><small>Safe rehearsal with no API cost</small></div>
    </label>
    <p className="ai-helper">{helper}</p>
    {!connected && !testMode && <button className="ai-setup-link" onClick={onSetup}>Connect OpenAI in setup →</button>}
    {error && <div className="ai-error"><span>!</span>{error}</div>}
    <button className="ask-ai-button" disabled={disabled} onClick={onAsk}>
      {busy ? "Analysing draft and current news..." : testMode ? "Run test recommendation" : "Ask Sol for my pick"}
      {!busy && <ArrowIcon />}
    </button>
    {result && <div className="ai-result">
      <div className="ai-result-meta">
        <span>{result.mode === "test" ? "TEST RESULT" : "SOL RECOMMENDS"}</span>
        <small>{result.mode === "test" && result.simulatedPick ? `Simulated pick #${result.simulatedPick}` : `Pick #${currentOverall}`}</small>
      </div>
      <div className="ai-primary">
        <div className={`hero-avatar ${result.primary.position.toLowerCase()}`}>{initials(result.primary.playerName)}</div>
        <div><span><PositionBadge position={result.primary.position} /> {result.primary.club}</span><h3>{result.primary.playerName}</h3><small>{result.primary.confidence} confidence</small></div>
      </div>
      <p className="ai-rationale">{result.primary.rationale}</p>
      <div className="ai-impact"><span>Squad impact</span><strong>{result.primary.squadImpact}</strong></div>
      {result.newsSummary && <div className="ai-detail"><span>Current research</span><p>{result.newsSummary}</p></div>}
      {result.risks.length > 0 && <div className="ai-detail"><span>Risks</span><ul>{result.risks.map((risk) => <li key={risk}>{risk}</li>)}</ul></div>}
      {result.mode === "live" && <button className="ai-log-button" disabled={!isMyTurn} onClick={() => onLog(result.primary.playerId)}>Log this pick at #{currentOverall}</button>}
      {result.mode === "test" && <p className="test-result-note">Test results cannot be logged into the live draft.</p>}
      <div className="ai-fallbacks"><span>Fallbacks</span>{result.fallbacks.map((pick, index) => <div key={pick.playerId}><b>{index + 2}</b><strong>{pick.playerName}</strong><small>{pick.position} · {pick.club}</small></div>)}</div>
      {result.sources.length > 0 && <div className="ai-sources"><span>Sources</span>{result.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>)}</div>}
      <p className="ai-timestamp">Fantrax data synced {formatTime(result.dataTimestamp)} · {result.model}</p>
    </div>}
  </div>;
}

function LiveTimeline({ order, picks, currentOverall, myTeamId }: { order: PlannedDraftPick[]; picks: DraftPick[]; currentOverall: number; myTeamId?: string }) {
  const pickMap = new Map(picks.map((pick) => [pick.overall, pick]));
  const rounds = [...new Set(order.map((pick) => pick.round))];
  return <section className="timeline-panel panel live-timeline"><div className="timeline-head"><div><p className="card-kicker">Fantrax draft order</p><h2>All {order.length} scheduled picks <span>· {rounds.length} rounds</span></h2></div><div className="timeline-legend"><span><i className="you" /> Your pick</span><span><i className="done" /> Completed</span><span><i className="now" /> On clock</span></div></div><div className="full-draft-grid">{rounds.map((round) => <div className="full-round" key={round}><strong>R{round}</strong><div>{order.filter((planned) => planned.round === round).map((planned) => { const pick = pickMap.get(planned.overall); return <span key={planned.overall} className={`${planned.teamId === myTeamId ? "mine" : ""} ${pick ? "complete" : ""} ${planned.overall === currentOverall ? "current" : ""}`} title={`#${planned.overall} · ${pick?.playerName ?? planned.teamName}`}><b>#{planned.overall}</b><small>{pick ? initials(pick.playerName) : planned.teamId === myTeamId ? "YOU" : initials(planned.teamName)}</small></span>; })}</div></div>)}</div></section>;
}

function Brand() { return <div className="brand"><span className="brand-mark"><LoomMark /></span><span>Draft<strong>line</strong></span></div>; }
function Rule({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) { return <div><span>{label}</span><strong className={accent ? "accent" : ""}>{value}</strong></div>; }
function ErrorBox({ message, warning = false }: { message: string; warning?: boolean }) { return <div className={`health-result ${warning ? "warning" : "warning"}`}><span>!</span><p>{message}</p></div>; }
function PositionBadge({ position }: { position: Position }) { return <span className={`position-badge ${position.toLowerCase()}`}>{position}</span>; }
function initials(name: string) { return name.split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase(); }
function formatTime(value: string) { return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(value)); }
function canEnterDraft(snapshot: FantraxSnapshot) { return snapshot.managers.length > 1 && snapshot.players.length > 0 && snapshot.draftOrder.length > 0; }
