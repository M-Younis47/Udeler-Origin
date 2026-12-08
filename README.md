<div align="center">
  <img src="resources/icon.svg" alt="Udeler Origin" width="128" />
  <h1>Udeler Origin</h1>
  <p>A desktop app for Windows, macOS and Linux that downloads the Udemy courses you own so you can watch them offline.</p>
  <p><a href="https://github.com/M-Younis47/Udeler-Origin/releases/latest"><b>Download the latest version</b></a></p>
</div>

---

## Download

Get the file for your system from the [latest release](https://github.com/M-Younis47/Udeler-Origin/releases/latest):

| System | Download the file ending in |
| --- | --- |
| Windows, installer | `-windows-setup.exe` |
| Windows, no install needed | `-windows-portable.exe` |
| macOS, Apple Silicon (M1 and later) | `-macos-arm64.dmg` |
| macOS, Intel | `-macos-x64.dmg` |
| Linux, any distribution | `.AppImage` |
| Debian, Ubuntu, Mint | `.deb` |
| Fedora, openSUSE | `.rpm` |

- **Windows** may show "Windows protected your PC" because the app is not code-signed. Choose **More info**, then **Run anyway**.
- **macOS** may say the app is damaged because it is not notarized by Apple. After copying it to Applications, run `xattr -cr "/Applications/Udeler Origin.app"` in Terminal once.
- **Linux AppImage**: make it executable with `chmod +x`, then run it.

## Features

- **Choose what to download.** Open a course, press **Download…**, and tick whole sections or single lectures. The dialog shows how many lectures you picked and their total length.
- **One download per course.** The Downloads screen lists each course as a single job with one progress bar, its speed and its own Pause, Resume, Cancel and Retry failed buttons. Pause all, Resume all and Stop all act on everything.
- **Resumable downloads.** A paused or interrupted lecture continues from where it stopped, and every finished file is checked against its SHA-256 fingerprint.
- **Sort your courses** by recently accessed, last updated, recently enrolled, newest, title, rating, students, length or your progress. Each card shows the value it is sorted by, and the choice is remembered.
- **Course details like on Udemy.** Each course shows its subtitle, instructors, rating, students, length, last update, language and level, plus an About tab with what you'll learn, requirements, who it's for and the full description. Downloading a course also saves a `Course info.html` page in its folder, readable offline in any browser.
- **Course updates and archiving.** New lectures an instructor adds are marked as new; lectures an instructor removes stay on disk in an "Archived" section.
- **Library and player.** The Library screen lists what you have saved beside a built-in player that plays lectures with their subtitles, remembers where you stopped and moves on to the next lecture.
- **Library search.** Press **Ctrl K** to search course titles, lecture titles and subtitle text across your whole library.
- **Bandwidth limit and download schedule.** Cap the speed at 128 KB/s up to 8 MB/s, or let downloads run only inside set hours such as overnight.
- **Deduplicated storage.** Identical files are stored once, and a cleanup task reclaims space from files nothing uses any more.
- **Library health check.** Verifies every downloaded file and re-downloads any that are damaged.
- **External drives.** Pin a course to an external disk or network share; it shows as offline while the drive is unplugged.
- **Vault mode.** Optional AES-256-GCM encryption for downloaded media, with the key kept in your operating system's credential store.
- **Windows 11 look.** A Fluent-style interface in light and dark, with the app's own title bar and the Mica backdrop on Windows 11 22H2 and later. English and Greek.

## Getting started

### Requirements

- [Node.js](https://nodejs.org/) 22.12 or later, with npm.
- **Windows:** Visual Studio Build Tools 2022 with the "Desktop development with C++" workload, because `better-sqlite3` compiles from source:
  ```
  winget install Microsoft.VisualStudio.2022.BuildTools --override "--wait --passive --add Microsoft.VisualStudio.Component.VC.Tools.x86.x64 --add Microsoft.VisualStudio.Component.Windows11SDK.26100"
  ```

### Run it

```bash
npm install
node node_modules/electron/install.js   # Electron 43 downloads its binary on first use
npm run dev
```

`npm run dev` reloads the interface as you edit it. Changes under `src/main` need a restart.

### Checks

```bash
npm run typecheck   # TypeScript, main and renderer
npm run lint        # ESLint
npm test            # Vitest
```

### Build installers

```bash
npm run build:win     # .exe installer, portable .exe, Store package
npm run build:mac     # .dmg
npm run build:linux   # AppImage, .deb, .rpm, snap, tar.gz
```

Installers are written to `dist/`. A Mac is needed for the macOS build.

### Publish a release

Releases are built by GitHub Actions on Windows, macOS and Linux. Raise the version in `package.json`, run `npm run prebuild`, add the version's section to `CHANGELOG.md`, then push a matching tag:

```bash
git tag v3.4.0
git push origin v3.4.0
```

The workflow publishes "Udeler Origin 3.4.0" with every installer, its notes taken from the changelog.

## Project layout

```text
src/
  main/          Electron main process: Udemy API, download engine, storage, tray, search
  preload/       The typed bridge between the main process and the interface
  renderer/      React interface: screens, the download picker, themes and translations
resources/       App icons (.svg, .png, .ico, .icns)
build/           Packaging resources and Windows Store tiles
```

## Security

- The interface runs with context isolation; file system and network access stay in the main process behind a typed bridge.
- Every bridge channel has a declared risk tier and a rate limit, and calls from embedded frames are refused.
- Udemy API responses are validated with Zod before the app uses them.
- The page runs under a strict Content Security Policy.

## Credits

Udeler Origin builds on [Udeler Reborn](https://github.com/M3rcena/Udeler-Reborn) by M3rcena, which continued the original [Udeler](https://github.com/FaisalUmair/udemy-downloader-gui) by FaisalUmair. Thank you to both projects and their contributors.

## License

MIT. See [LICENSE](LICENSE).
