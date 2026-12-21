# Omsi-Hub Reborn — initial development track

**Status: prototype / not a release.** There is no compiled Reborn build yet.

## Source lineage

- Omsi-Hub 1.1.1: `36821f1b58c91bd7b6693c09c0da271553515d92`.
- Omsi-Hub 1.2.2: `5bec5e48a333a449c0a174386d243105aa18fb31`, 55 commits after 1.1.1. Use this descendant as the starting point to preserve the entire upstream change set rather than rewriting the changes by hand.
- `reborn/develop` is based on the 1.2.2 tag, not the later main branch. Main is not modified.
- Candidate game source: [Luc's historical engine fork](https://github.com/Luc-nbr/openOMSI/tree/b2244cf6c101fc6ed9c9bdd12b00d383433217c2), the revision already pinned in Cargo.toml. The game binary target is `omsi-hub-game`. Its root license is MIT; preserve all applicable notices, including the launcher license and third-party notices. The exact build that ran the user's company buses has not yet been verified.

## First increment

The portable launcher can discover a fork runtime staged beside it in `runtime/`; the setup prefers it and retains the normal compatibility checks. The upstream launcher is no longer consulted when the bundled game is present. Launcher data goes into a separate Reborn app-data folder, and the updater points at the Reborn repository without the original signing key. Existing development and fixture setups without a bundle still support the external engine.

Build both components separately, retaining the runtime's required assets, libraries and notices. For Windows x64 the runtime needs the game executable and matching Steam library. Package only clean build artifacts, not an existing installation containing private saves.

```powershell
node --test tools/stage-reborn-windows.test.mjs
node tools/stage-reborn-windows.mjs <path-to-built-launcher.exe> <clean-runtime-folder> <new-portable-folder>
```

Launch `Omsi-Hub-Reborn.exe` from the generated portable folder, select the original OMSI 2 installation, and verify that no separately installed openOMSI is needed. This is a staging recipe, not an installer or a game build. macOS and Linux packaging follow only after the Windows engine is proven.

## Required validation before release

1. Build launcher and engine from pinned sources using their documented build environments. Verify engine executable version and plugin ABI; do not lower compatibility gates.
2. Start the staged launcher on a clean Windows profile; confirm runtime recognition, plugin install, and a free drive using original OMSI 2 content. Verify settings and runtime files do not collide with existing installations.
3. Company traffic is the primary acceptance test: create a fleet with multiple buses and drivers, assign tours, drive a company duty, and verify the actual buses appear on map roads according to their assigned trips. Check departures, vehicle selections and driver assignments. The new plugin uses `timetable.set_ai_trips`; a game build that does not expose it needs engine work, not a bypass of the version test.
4. Retest the 1.2.0–1.2.2 changes: RosterFlow duty cards (PDF), roster split and long duties, company session duties and vehicles, custom lines and depot data, invitations and friend joining, Companion heartbeat and startup/crash fixes, and the game-loading plugin time budget.
5. The 1.2.2 online endpoint is inherited as code, not as permission to operate the old service. Verify availability and authorization; use a local account for tests and set up Reborn-owned services before offering online functionality.
6. Verify migration from backed-up 1.1.1 company saves, settings and mods, without modifying original copies. Repeat on Linux/macOS after a supported bundle layout is implemented.
7. Do not tag or publish a release until the runtime and company-traffic tests pass. Configure Reborn's own updater signing only when there is a trusted release pipeline.
