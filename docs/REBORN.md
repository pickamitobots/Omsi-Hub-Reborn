# Omsi-Hub Reborn — initial development track

**Status: 1.0.0 public preview (Windows launcher only).** The bundled game runtime is not yet a verified build; the separate installed openOMSI fallback is required.

## Source lineage

- Omsi-Hub 1.1.1: `36821f1b58c91bd7b6693c09c0da271553515d92`.
- Omsi-Hub 1.2.2: `5bec5e48a333a449c0a174386d243105aa18fb31`, 55 commits after 1.1.1. Use this descendant as the starting point to preserve the entire upstream change set rather than rewriting the changes by hand.
- `reborn/develop` is based on the 1.2.2 tag, not the later main branch. Main is not modified.
- Candidate game source: [Luc's historical engine fork](https://github.com/Luc-nbr/openOMSI/tree/b2244cf6c101fc6ed9c9bdd12b00d383433217c2), the revision already pinned in Cargo.toml. The game binary target is `omsi-hub-game`. Its root license is MIT; preserve all applicable notices, including the launcher license and third-party notices. The exact build that ran the user's company buses has not yet been verified.

## First increment

The portable launcher can discover a fork runtime staged beside it in `runtime/`; it tries that runtime first and retains the normal compatibility checks. If it is unavailable, incompatible, fails to spawn or exits nonzero within a three-second startup check, it can use the installed official openOMSI from its launcher or Reborn's chosen folder. A normal exit, a slow map load, or a later crash does not automatically restart the drive; an OS execution-policy refusal is not bypassed. The running engine's plugin directory follows the actual process, including the company's duty and fleet assignment. The launcher reports a fallback to the player. Launcher data goes into a separate Reborn app-data folder, and the updater points at the Reborn repository without the original signing key.

## Offline-first desktop

The company simulation, saves, timetable and bus thumbnails use local data and rendering. Account services, leaderboards and cloud sync are disabled until a Reborn-owned backend exists. The original account server is not contacted and its credential store is not read. Existing cloud-linked company copies open locally; cloud metadata is preserved rather than deleted. A debug-only loopback stand-in remains available for development. The optional GitHub update check and explicit multiplayer networking are separate features. No Steam ownership or content checks are changed.

### Import local Omsi-Hub saves

Settings → Import saves detects the normal Omsi-Hub data folder (`%APPDATA%/Omsi-Hub` on Windows; the corresponding application-data directory on macOS and Linux). The older `~/.openomsi` source is still selectable. First-run migration prefers the standalone installation. The preview lists companies, careers, profiles, own lines, and depots. Import is a one-way, local copy, not synchronization. Existing Reborn files and all sidecars of existing companies are kept, and conflicts are shown explicitly. Account tokens, online/cloud caches and original installation settings are not copied; only an allowlist of local preferences and the profile name is read from the normal launcher's `settings.json`. Imported company owners appear in the profile picker. For best consistency close the original launcher before importing.

### Official openOMSI fallback fleet (experimental)

The bundled runtime remains the first option and uses its original fleet module. For an official openOMSI fallback, Reborn exports today's or the selected future day's assigned trips with line, tour, departure, delay, vehicle and driver IDs and vehicle identity metadata. Trips without a bus or driver, uncovered late departures and the player's block are excluded. The fallback module requires a matching company, map, service date and short-lived launcher heartbeat. With openOMSI 0.3.62's stock `timetable.tour`, `timetable.buses`, `traffic.spawn_on_trip` and `traffic.remove` API, it leaves matching AI buses on the road and attempts to start missing trips near their scheduled departure (bounded retries; no duplicate start). If a timetable entry cannot be resolved, it avoids suppressing the rest of the map's traffic. Missing API, missing heartbeat or wrong map/date leaves ordinary traffic alone.

For openOMSI 0.3.62 or newer, Reborn generates a temporary, date-specific Chrono archive for each company duty, with an AI-only synthetic timetable and a single-vehicle depot group for each assigned bus (model, repaint, plate and fleet number). It deactivates the map's original timetable lines, including custom TTL lines, before the stock scheduler starts. Only the player's required original tours are reintroduced, with their original trip indices and a group that cannot produce an AI bus. The native scheduler runs the company's synthetic tours without additional manual Lua spawning; ordinary road traffic is unaffected. The archive is mounted only by that process; neither the original map timetable nor the original AI lists are modified. The plugin recognizes the synthetic tours and maps them back to the original company lines and tours for the fleet map and takeover, and can remove unexpected or cancelled timetable vehicles. The last fallback engine's diagnostics are kept locally in `reborn-game.log`. The archive is removed on normal exit; a crash leaves only an unmounted archive, not modified map files. Missing bus files and ambiguous schedules are reported, and missing map trip references are skipped and logged without substituting another route. This is generic across local companies; the player's required buses and repaints must be installed. Changes to assigned vehicles/repaints during a drive require restarting it. Overnight/date changes and delay synchronization remain limited. Actual gameplay with the 0.3.62 engine has shown correctly painted company buses; the new timetable isolation still needs visual validation.

Build both components separately, retaining the runtime's required assets, libraries and notices. For Windows x64 the runtime needs the game executable and matching Steam library. Package only clean build artifacts, not an existing installation containing private saves.

```powershell
node --test tools/stage-reborn-windows.test.mjs
node tools/stage-reborn-windows.mjs <path-to-built-launcher.exe> <clean-runtime-folder> <new-portable-folder>
```

Launch `Omsi-Hub-Reborn.exe` from the generated portable folder, select the original OMSI 2 installation, and verify that no separately installed openOMSI is needed. This is a staging recipe, not an installer or a game build. macOS and Linux packaging follow only after the Windows engine is proven.

## Required validation before a stable bundled-runtime release

1. Build launcher and engine from pinned sources using their documented build environments. Verify engine executable version and plugin ABI; do not lower compatibility gates.
2. Start the staged launcher on a clean Windows profile; confirm runtime recognition, plugin install, and a free drive using original OMSI 2 content. Verify settings and runtime files do not collide with existing installations.
3. Company traffic is the primary acceptance test: create a fleet with multiple buses and drivers, assign tours, drive a company duty, and verify the actual buses appear on map roads according to their assigned trips. Check departures, vehicle selections and driver assignments. The new plugin uses `timetable.set_ai_trips`; a game build that does not expose it needs engine work, not a bypass of the version test.
4. Retest the 1.2.0–1.2.2 changes: RosterFlow duty cards (PDF), roster split and long duties, company session duties and vehicles, custom lines and depot data, invitations and friend joining, Companion heartbeat and startup/crash fixes, and the game-loading plugin time budget.
5. The 1.2.2 online endpoint is inherited as code, not as permission to operate the old service. Verify availability and authorization; use a local account for tests and set up Reborn-owned services before offering online functionality.
6. Verify migration from backed-up 1.1.1 company saves, settings and mods, without modifying original copies. Repeat on Linux/macOS after a supported bundle layout is implemented.
7. Do not publish a stable bundled-runtime release until the runtime and company-traffic tests pass. Configure Reborn's own updater signing only when there is a trusted release pipeline.
