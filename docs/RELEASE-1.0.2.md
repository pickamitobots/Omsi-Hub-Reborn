# Omsi-Hub-Reborn 1.0.2

This update expands bus company management and depot operations. The planned 1.0.2 and 1.0.3 features have been combined into this release, with further work planned for future updates.

## Fleet maintenance and workshop

- Seven individually worn components: engine, gearbox, brakes, tyres, suspension, battery and cooling system. Mileage and age affect wear; worn components increase the likelihood of breakdowns.
- Periodic inspections with pass/fail results, dates and costs. Critically worn or overdue vehicles cannot be dispatched until they are made roadworthy.
- Parts inventory and component replacements, with costs, time out of service and recorded maintenance history. Parts fitted during workshop repairs also restore the matching component.
- Assign mechanics to component specializations. An available matching specialist reduces repair time and labour costs.
- Roadside recovery is recorded in maintenance history and charged separately when applicable (simulated, not a 3D tow truck).

## Depot and company operations

- Purchase up to five secondary parking depots, with a choice of name, separate capacity and yard configuration.
- Transfer off-duty vehicles between depots, with capacity checks and a transfer cost. New vehicles can use available secondary parking when the main yard is full.
- Independently arrange the parking areas and use the existing straight/diagonal parking, surfaces and parts-donor zones. Buildings and workshop services remain central for now.
- Depot 3D lighting follows the company's clock; decorative staff cars can appear near offices. Existing first-person exploration and depot editor remain available.
- Compatible defaults for older company saves, and additional European Portuguese translations.

## Installation and testing

Windows x64: NSIS setup EXE, portable ZIP or standalone EXE. Linux x64: AppImage, DEB or RPM. No macOS build. Back up company saves before updating. Select the real OMSI 2 installation and your separately installed openOMSI in the launcher settings; a missing company map prevents time simulation. The packages do not contain the original game assets or a separate game runtime. The packages are unsigned; download this release manually.

Please test several simulated days, component replacement and stock consumption, inspection failures and expiry, workshop availability, depot transfers and capacity, day/night graphics, first-person movement, saved data after reopening, and existing companies imported from earlier releases. Multiplayer needs additional testing; four local network tests could not connect to their host. The openOMSI graphical fire API integration is **not included** in this release.

Report bugs in the [Discord bug reports channel](https://discord.com/channels/1549504050955948142/1586382625042600117) or [GitHub Issues](https://github.com/pickamitobots/Omsi-Hub-Reborn/issues). Include your platform, launcher and openOMSI versions, map, steps to reproduce, expected/actual behaviour, screenshots and relevant logs (remove private information).

SHA256SUMS.txt contains package checksums; BUILD-COMMIT.txt identifies the exact source commit. Original copyright, licence and third-party notices preserved. Thank you to Luc for the original project and for permitting the continuation.
