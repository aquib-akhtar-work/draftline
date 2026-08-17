# Draftline

Draftline is a local-first, read-only Fantrax Premier League draft assistant. It reads the connected league directly through Fantrax's official beta REST API and applies the custom scoring and squad rules in `THE LEAGUE.md`.

## Run locally

Requirements: Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. No environment variables or configuration files are required. Fantrax and optional OpenAI credentials are entered in the setup wizard.

## Connect Fantrax

1. Sign in to Fantrax and open your User Profile.
2. Copy the **Secret ID** documented on `https://www.fantrax.com/developer`.
3. Paste it into Draftline's setup wizard. Do not enter your Fantrax password.
4. Choose one of the leagues returned by Fantrax.
5. Confirm the live team count, draft order, player pool and your team identity.

The Secret ID is submitted to the local Next.js server and used with Fantrax's `getLeagues` endpoint. It is never written to local storage, placed in a URL, logged, or returned by an API response. The server:

- generates a random 256-bit local encryption key automatically at `data/.session-key`;
- encrypts the Secret ID with AES-256-GCM;
- stores only the encrypted value in SQLite;
- gives the browser an opaque HTTP-only, SameSite=Strict session cookie;
- erases the stored credential when **Disconnect** is selected.

For anything other than localhost, serve the application over HTTPS and protect the setup and API routes with user authentication.

## Connect the AI analyst

The final setup step can optionally connect an OpenAI Platform API key. The app validates access to `gpt-5.6-sol`, encrypts the key with AES-256-GCM, stores it only on the server, and erases it when OpenAI or Fantrax is disconnected. No OpenAI credential is placed in an environment variable or returned to the browser.

A ChatGPT subscription does not authorise API calls and API usage is billed separately by OpenAI. Create a project API key at `https://platform.openai.com/api-keys`.

When the connected Fantrax team is on the clock, **Ask Sol for my pick** refreshes the league and sends Sol:

- the exact scoring and squad rules from `THE LEAGUE.md`;
- the dynamically discovered manager count, rounds and remaining draft order;
- the user's current squad and every completed or locally logged pick;
- only players Fantrax currently verifies as available;
- the Fantrax sync timestamp.

Sol uses OpenAI's built-in web search for current injury, transfer, suspension, role and opinion context. Its structured answer is validated against the live available-player IDs before it is displayed. An unavailable or duplicate recommendation is rejected rather than shown.

**Test mode** can run at any time without an OpenAI key. It refreshes Fantrax and exercises the full request/result UI with the local deterministic ranking engine, but makes no OpenAI or web-search call, incurs no API charge, and cannot log its simulated result into the live draft.

## Live league discovery

The connected draft room does not assume nine managers, draft position one, 15 rounds, or a standard snake order. It derives:

- leagues and owned team identities from `getLeagues`;
- teams, managers, configuration and the complete player pool from `getLeagueInfo`;
- every scheduled/current draft slot from `getDraftPicks`;
- completed picks live from `getDraftResults`.

If Fantrax has not released a draft order, the wizard reports that fact and does not create one. The draft room starts only after Fantrax returns teams, players and scheduled picks.

The initial squad requirements and recommendation scoring still come from `THE LEAGUE.md`. This is intentional: the application never substitutes generic FPL scoring when exact live categories are unavailable.

## Run with Docker (UmbrelOS or macOS)

Docker keeps the app and its Node.js runtime consistent across your Umbrel server and MacBook. The SQLite database and encrypted credentials live in the persistent draftline_data volume.

Run:

    docker compose up -d --build

Then open http://localhost:3000 on the same machine. On UmbrelOS, use the server's Tailscale address from your MacBook, for example http://100.x.y.z:3000. Keep port 3000 private to your Tailscale network; do not expose it directly to the public internet.

If port 3000 is already used on the server, set a different host port before starting, for example DRAFTLINE_PORT=3001 docker compose up -d --build.

To update after pulling new code:

    git pull
    docker compose up -d --build

To stop it without deleting league credentials:

    docker compose down

The OpenAI and Fantrax credentials are entered through the setup wizard and stored inside the persistent volume; no .env file is needed.

## Verification

```bash
npm test
npm run typecheck
npm run build
npm audit --omit=dev
```

Tests cover dynamic league size and order normalization, Secret ID transport, snake calculations, exact squad validation, formations, duplicate prevention, draft sync idempotency, stale-state fallback, availability filtering, the league's custom scoring examples and the structured AI response contract.

## Architecture

- `src/providers/fantrax.ts`: direct Fantrax API client and tolerant response normalization
- `src/server/fantrax-session-store.ts`: encrypted credential sessions
- `src/app/api/fantrax`: connect, select, refresh and disconnect routes
- `src/app/api/openai` and `src/app/api/ai`: encrypted OpenAI connection and recommendation routes
- `src/server/openai-connection-store.ts`: encrypted OpenAI API-key storage tied to the opaque Fantrax session
- `src/domain`: draft calculations, squad rules, scoring and ranking
- `src/components/fantrax-app.tsx`: setup wizard and dynamic draft room

Fantrax labels the API v1.3 Beta and describes its documentation as a draft. Response normalizers are deliberately isolated so they can be adjusted after the first real league response without changing the UI or draft engine.
