<p align="center">
  <a href="https://github.com/pickamitobots/Omsi-Hub-Reborn"><img src="assets/brand/banner.png" alt="Omsi-Hub-Reborn — built for realism, made for immersion." width="100%"></a>
</p>

<p align="center">
  <a href="https://github.com/pickamitobots/Omsi-Hub-Reborn/releases"><b>Downloads</b></a> ·
  <a href="https://github.com/pickamitobots/Omsi-Hub-Reborn/issues">Report a bug</a> ·
  <a href="docs/REBORN.md">Development notes</a>
</p>

# Omsi-Hub-Reborn

A continuation of Omsi-Hub, based on the 1.2.2 code, with the original project's authorship and notices preserved. Reborn's own version numbering starts at **1.0.0**.

## First public preview — Windows x64

This is an experimental, portable launcher. It uses your existing openOMSI installation; an independent bundled game runtime is planned but is not included in this preview. macOS and Linux packages are not yet available.

### Requirements and installation

- Windows 10/11, 64-bit, with Microsoft Edge WebView2 Runtime.
- An original OMSI 2 installation (maps, buses and mods).
- An installed copy of openOMSI. Version 0.3.62 or newer is recommended for the experimental company traffic plugin.
- Download the Windows ZIP from [Releases](https://github.com/pickamitobots/Omsi-Hub-Reborn/releases), extract it to a new folder, launch Omsi-Hub-Reborn.exe and select your OMSI 2 and openOMSI folders.
- Back up your original saves. Settings > Import saves can copy local companies, careers, profiles, own lines and depots from the original Omsi-Hub without overwriting existing Reborn saves.

## Features

- Offline company management, including drivers, timetables, roster planning, fleet management and local bus previews.
- Work shifts, tours, free drive, company duties and local careers.
- Company traffic integration in openOMSI: the launcher installs its own plugin and exports assignments (model, livery, number and schedules). Date-specific timetable overrides are temporary and do not rewrite the map's original AI list or timetable. This is experimental; installed models and liveries must match the assignments.
- Separate local data folder, Reborn branding and animated logo.
- Line, timetable, depot and livery editors inherited from the original application.

Account services, cloud saves and leaderboards are disabled; no Reborn online backend exists yet. The preview has no signed automatic updater. Download future versions manually.

## Development

- [Reborn architecture and limitations](docs/REBORN.md)
- [Launcher architecture](docs/ARCHITECTURE.md)
- [Original update and packaging notes](docs/UPDATES.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

The Rust workspace builds the launcher with cargo build -p omsi-hub. Its pinned historical openOMSI dependency requires access to the authorized source. The public preview is not a claim that the separate game runtime or all platforms have been verified.

## Licence

Copyright (c) 2026 Omsi-Hub. All rights reserved. The original [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) remain in force. Reborn is a continuation, not a transfer of the original copyright or a change to the original licence.

This fan project is not affiliated with the makers or publishers of OMSI 2, and is separate from openOMSI.
