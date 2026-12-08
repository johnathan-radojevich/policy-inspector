# Policy Inspector

A desktop app for working insurance incidents: look up any policy or quote, see its history and
what each transaction changed, compare two records, review production requests, send HTTP calls,
and keep the incident's ServiceNow work notes and Digital.ai Agility card beside it.

Built with Tauri 2, React and TypeScript.

## Status

Most of the app runs on mock data. Nothing here talks to a real policy server, ServiceNow,
Agility or Microsoft Fabric yet; each of those sits behind a function in `src/domain/source.ts`
that currently returns invented data. The one real integration is the HTTP client in the
Requests workspace, which sends real requests from the desktop app.

## Running it

With [devenv](https://devenv.sh) and direnv, entering the folder sets up Rust, Node and pnpm:

```sh
dev      # desktop app with hot reload
ui       # UI only, in a browser at http://localhost:1420
check    # type-check and bundle the UI, then check the Rust side
bundle   # release build
```

Without devenv you need Rust, Node 22 and pnpm:

```sh
pnpm install
pnpm tauri dev
```

## Where things are

- `src/domain/source.ts`: the seam to the policy servers, ServiceNow, Agility and Fabric.
- `src/domain/http.ts`, `src-tauri/src/lib.rs`: the HTTP client.
- `src/state/store.tsx`: all UI state and the actions that change it.
- `src/agent/agent.ts`: the seam for the in-app agent, currently a stand-in.
- `src/components/`: the screens.
