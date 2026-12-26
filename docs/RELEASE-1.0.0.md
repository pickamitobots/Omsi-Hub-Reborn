# Omsi-Hub-Reborn 1.0.0 — expanded public preview

Reborn continues Omsi-Hub 1.2.2, preserving the original project's authorship and notices, with a new identity and an offline-first design. This update expands the first public release to Windows x64, Linux x64 and macOS Apple Silicon.

## Added
- Reborn branding, new logos (light/dark), animated loading/startup logo and separate application identity.
- Offline company simulation, local saves, local vehicle previews and liveries, without a legacy Omsi-Hub account or cloud service.
- Local migration from the original Omsi-Hub: companies, careers, driver profiles, custom lines and depots. Existing Reborn saves are protected from overwrite.
- Experimental openOMSI company traffic plugin: uses your scheduled buses, repaint, number, licence plate, driver, route and departure time; automatically installs the required plugin when launching a duty.
- Fleet-number editing before purchase and vehicle scrapping.
- Expandable depot and manual relocation of parked buses.
- European Portuguese (PT-PT) localisation: 3,076 translated entries, including the main company, depot, dealer and driving screens.
- Support for an optional separate Reborn game runtime with fallback to installed openOMSI; compatibility checks remain enabled. The independent runtime is not included in this preview.

## Fixed and improved
- Temporary company timetable overrides reduce overlapping default and company AI buses (including custom timetables); original map schedules and AI lists are not rewritten. Ordinary road traffic remains active.
- Correct fleet identities, assigned liveries and timetable matching for company traffic; unmatched or missing vehicle content is logged rather than substituted blindly.
- Restored the original lightweight 3D depot models and locally generated livery atlases; removed experimental native bus meshes. Improved queueing, GPU resource cleanup and graphics-failure recovery.
- Corrected depot pointer picking at different window scales and camera positions, while preserving expansion and bus movement.
- Expanded Portuguese translations and corrected language-dependent launcher self-tests.
- Separate local data directory, Reborn release/update repository, and offline operation without contacting legacy account services.

## Downloads
| Platform | Package |
| --- | --- |
| Windows 10/11 x64 | `Omsi-Hub-Reborn-1.0.0-windows-x64-setup.exe` (installer), or the portable ZIP / standalone EXE |
| macOS Apple Silicon (arm64) | `Omsi-Hub-Reborn-1.0.0-macos-arm64.dmg` |
| Linux x64 | `Omsi-Hub-Reborn-1.0.0-linux-x64.AppImage`, `.deb` or `.rpm` |

The Windows portable ZIP includes the launcher and notices. The packages contain the launcher and its integrated plugin; they do **not** redistribute OMSI 2, its DLC/maps/buses or an unverified independent openOMSI runtime. Keep your original OMSI 2 and an installed openOMSI; 0.3.62 or newer is recommended for the experimental company traffic plugin. The required vehicle models and repaints must be installed locally. On first start, select both game directories. Back up your company saves before importing.

## Preview limitations
- Company traffic is experimental; results vary by map, schedule and bus add-on. Restart a drive after changing assignments. Native gameplay on every platform is not yet validated.
- PT-PT is expanded but not complete; remaining untranslated strings fall back to English.
- Cloud saves, original account services and leaderboards are disabled; a new online backend is not part of this release.
- The standalone runtime is not validated. Downloads and updates are manual; the Windows executable is not digitally signed and the Mac app is ad-hoc signed, not notarised. Intel Macs are not included.
- This remains a public **pre-release**, not a fully validated stable version.

Release checksums are provided in SHA256SUMS.txt; BUILD-COMMIT.txt identifies the source commit. Report reproducible problems in [Issues](https://github.com/pickamitobots/Omsi-Hub-Reborn/issues).

## Português (Portugal)
- Novo logótipo e identidade Reborn, com animação.
- Gestão da empresa, gravações, pré-visualizações e pinturas locais sem conta antiga; importação de empresas, carreiras, perfis, linhas e recolhas.
- Plugin experimental de tráfego da empresa: utiliza os autocarros escalados com pintura, número, matrícula, motorista, linha e horário; isolamento temporário de horários para reduzir duplicações com a IA do mapa.
- Número de frota editável antes da compra, opção de sucata, expansão da recolha e movimentação dos veículos.
- Regresso aos modelos 3D clássicos, correção do ponteiro do rato e melhor gestão dos recursos gráficos.
- Tradução PT-PT alargada a 3 076 entradas (ainda não integral).
- Instaladores Windows, Linux e macOS Apple Silicon. É necessário o OMSI 2 original e o openOMSI instalado; o motor independente e os serviços de conta/nuvem não estão incluídos.

Preserved original copyright, licence and third-party notices. Thank you to Luc for the original project and for permitting the continuation.