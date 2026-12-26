# Reborn updates (1.0.1)

The only repository used by Reborn is [pickamitobots/Omsi-Hub-Reborn](https://github.com/pickamitobots/Omsi-Hub-Reborn). The launcher checks its GitHub Releases API without a login. Company saves and settings remain local.

## What the public 1.0.0 can do

Version 1.0.0 already uses this repository to discover higher normal releases. Drafts and pre-releases are ignored. It was built without a Tauri updater public key and its release has no signed updater manifest. It can therefore offer a normal 1.0.1 release for manual download but cannot install it automatically. Do not remove signature verification to work around that.

## What 1.0.1 prepares

- Only normal releases with canonical tags `reborn-vMAJOR.MINOR.PATCH`, newer than the running version, and a package for the correct OS and CPU are eligible.
- The in-app installer asks for that specific release's `latest.json`, checks that the manifest offers exactly the expected version, then lets Tauri verify the package's signature before installation.
- Automatic installation is possible for Windows x64 (NSIS) and Linux x64 (AppImage). DEB/RPM installations use the manual release page instead. macOS is not part of the Reborn package matrix.
- A release that has no manifest or platform signature is only offered for manual download. The user can disable checks or unattended installation in Settings. Updates are not initiated while a game runs.
- The workflow on `reborn/1.0.1-dev` uploads Actions artifacts by default. Only an explicit `publish` dispatch can publish, after both platform builds succeed. The separate publication job has repository contents write permission. The signed test workflow never publishes; its test manifest URLs refer to future release assets, not an available update.

## One-time setup before publishing a signed build

1. The repository owner generates a **new Reborn-only Tauri signing key** on their own computer:
   `npx @tauri-apps/cli@2 signer generate -w ~/.tauri/omsi-hub-reborn.key`.
   Keep the private key and password secure and backed up. Never paste them into the chat or commit them to GitHub. Do not reuse the original project's key.
2. Put only the public key (.pub) into `app/tauri.conf.json` at `plugins.updater.pubkey`.
3. With the owner's approval, configure repository Actions secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. The user can enter these privately in the GitHub Settings UI.
4. Manually run the Release workflow on the development branch with `signed_test` checked. It builds NSIS / AppImage / DEB / RPM, copies the signed NSIS and AppImage .sig files, and generates a test manifest with `tools/update-manifest.mjs`. No release is published. Test both launchers and signatures before preparing a normal release.
5. For a later approved release, use the same signing key, update the version, publish the signed native files plus their signatures and `latest.json` under the exact matching `reborn-v<version>` tag. The release must be neither draft nor pre-release for the standard updater. Never point a stable manifest at unsigned packages or a different commit.
6. Existing 1.0.0 users install the first signed launcher once manually. Subsequent signed stable updates can install automatically with the same public key. If the private key is lost, a new manual install is needed.

Actual end-to-end installation has not yet been validated. A local manifest test uses fake signatures to validate structure and failure cases, not cryptographic authenticity. Tauri must verify actual release signatures during the signed update test.
