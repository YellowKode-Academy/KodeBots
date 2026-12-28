# Publishing a version

How the files a person downloads are made, checked and published. Written for whoever maintains KodeBots.

## What is published

| System | File | What it is |
|---|---|---|
| Windows 10 and 11, 64-bit | `KodeBots-Setup-<version>.exe` | Installer made with Inno Setup. For the current user only, no administrator. |
| Windows 10 and 11, 64-bit | `KodeBots-<version>-windows-x64.zip` | The same app in a folder, with `KodeBots.cmd` to start it. Nothing is installed. |
| macOS, Apple Silicon | `KodeBots-<version>-macos-arm64.zip` | `KodeBots.app`. |
| Linux, x64 | `kodebots-<version>-linux-x64.tar.gz` | A folder with `install.sh` and `uninstall.sh`. |
| each system | `SHA256SUMS-<target>.txt` | The checksum of the files above. |

Every package carries the app built by `npm run build:app` and the official Node.js, unchanged. The version and the SHA-256 of each Node.js download are written in `scripts/release/runtime.mjs`; a download that does not match is refused. Claude Code is never included.

## Steps

1. Change `version` in `package.json` (and run `npm install` so `package-lock.json` follows).
2. Run the checks: `npx tsc --noEmit`, `npm run i18n`, `npm run leaks`, `npm test`.
3. Commit, push, and create the tag: `git tag v<version> && git push origin v<version>`.
4. The `release` workflow builds the three systems. On each one it runs the suite, builds the package and tries it the way a person would (`scripts/release/try-package.mjs`: install or unpack, open it the way the icon does with no other Node.js around, click the icon again, close, remove; on Windows also install over a KodeBots that is open, and on macOS also open the app through the system with `open`). The packages are kept as files of the run.
5. Download them and publish, from your own computer:

   ```bash
   gh run download <run id> --dir release-files
   gh release create v<version> release-files/*/* --title "KodeBots <version>" --notes-file <notes>
   ```

The workflow only reads the repository (`permissions: contents: read`): it cannot publish, by design. Publishing is a decision of a person.

## Building on your own computer

```bash
npm run build:app
npm run build:release                  # the package of this system, in release/
node scripts/release/try-package.mjs   # installs it in a temporary folder, tries it, removes it
```

On Windows the installer needs Inno Setup 6.3 or newer (`node scripts/release/get-inno.mjs` installs the version written in `runtime.mjs` for the current user, after checking its checksum). `--no-installer` builds only the zip. The macOS package is built on a Mac.

## Moving to another Node.js

Change `version` in `scripts/release/runtime.mjs` and copy the six checksums from `https://nodejs.org/dist/v<version>/SHASUMS256.txt`. Then run the whole suite with that Node.js before publishing.

## What is not done yet

- The files are not signed. Windows shows the SmartScreen warning and macOS asks the owner to allow the app in Privacy & Security. Signing needs a paid certificate (Windows) and an Apple developer account (macOS). On a Windows 11 computer with Smart App Control turned on, an unsigned installer is blocked with no way around; whether the zip opens there has not been tried.
- There is no automatic update: the owner downloads the new version and installs it over the old one. KodeBots does not look for new versions of itself.
- No package for Intel Macs, Windows on ARM or Linux on ARM. The checksums for those are already in `runtime.mjs`.
