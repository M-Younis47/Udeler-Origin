<div align="center">
  <img src="resources/icon.svg" alt="Udeler Origin" width="128" />
  <h1>Udeler Origin</h1>
  <p>A desktop app for Windows, macOS and Linux that downloads the Udemy courses you own so you can watch them offline.</p>
  <p><a href="https://github.com/M-Younis47/Udeler-Origin/releases/latest"><b>Download the latest version</b></a></p>
</div>

---

Udeler Origin continues [Udeler Reborn](https://github.com/M3rcena/Udeler-Reborn). It keeps everything Reborn could do, fixes its known download bugs, adds a picker for choosing sections and lectures, groups downloads by course, shows course details like Udemy does, and has a new Windows 11 style interface. [See what changed](#udeler-origin-compared-with-udeler-reborn).

## Contents

- [Download](#download)
- [How to use it](#how-to-use-it)
- [Udeler Origin compared with Udeler Reborn](#udeler-origin-compared-with-udeler-reborn)
- [All features](#all-features)
- [Where your files go](#where-your-files-go)
- [Questions](#questions)
- [For developers](#for-developers)
- [Credits](#credits)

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

## How to use it

1. **Sign in.** Choose **Sign in with Udemy** and log in as you do on the website. For a company account, switch on **Udemy Business account** and enter your company's Udemy address. You can also paste an access token instead.
2. **Pick a course.** **My Courses** lists every course you own. Filter by name, or sort by recently accessed, last updated, newest, rating, length and more.
3. **Choose what to download.** Open the course and press **Download…**. Tick whole sections or single lectures; the dialog shows how many lectures you picked and their total length.
4. **Follow the download.** **Downloads** shows each course as one card with its progress. Pause, resume or cancel a course, or use **Pause all**.
5. **Watch.** **Library** lists what you have saved next to a player that shows subtitles, remembers where you stopped and goes on to the next lecture. Press **Ctrl K** to search titles and subtitles across everything you saved.

Settings has the download folder, video quality, which subtitle languages to save, a speed limit, download hours, attachments, and vault encryption.

## Udeler Origin compared with Udeler Reborn

Udeler Origin 3.4.0 against Udeler Reborn 3.3.2, its starting point.

### Downloading

| | Udeler Reborn 3.3.2 | Udeler Origin 3.4.0 |
| --- | --- | --- |
| Choosing what to download | The whole course, or one lecture at a time | A picker with every section: tick whole sections or single lectures, with the lecture count and total length |
| Downloads screen | One long queue of single lectures | One card per course, with its progress, speed and its own Pause, Resume, Cancel and Retry failed |
| Lectures at once | 3 in parallel | 1 at a time, which causes fewer network errors |
| When the network drops | One attempt (5 with Auto-Retry on), starting again from zero | 4 attempts (8 with "Retry longer"), waiting longer between each and resuming the part already saved |
| Section folders | The section title: `How React Works Behind the Scenes` | Udemy's number first: `11 - How React Works Behind the Scenes`, so folders sort in course order |
| Lecture numbers | Counted by the app | Udemy's own numbers, the same as on the course page |
| Course information | Not saved | `Course info.html` in the course folder, readable offline |
| Subtitles | Every language Udemy has, for every lecture | Only the languages you choose, or all of them |
| App data | A database file inside the downloads folder | Kept with the app's data on the system drive; the downloads folder holds only your courses |
| Speed limit | A number typed in KB/s | A choice from 128 KB/s to 8 MB/s, or Unlimited |

### Courses

| | Udeler Reborn 3.3.2 | Udeler Origin 3.4.0 |
| --- | --- | --- |
| Course list order | Udemy's order only | Sort by recently accessed, last updated, recently enrolled, newest, title, rating, students, longest, shortest or progress |
| Course page | A popup with the lecture list | A full page with Udemy's subtitle, instructors, rating, students, length, last update, language and level |
| About the course | Not shown | What you'll learn, requirements, who it's for and the description |
| Lecture list | One long list | Udemy's sections as cards that open and close, each showing how much is saved and its length |
| Download status | Icons in the lecture row | Coloured labels on courses and lectures: Saved, Downloading, Waiting, Paused, Failed |

### Interface

| | Udeler Reborn 3.3.2 | Udeler Origin 3.4.0 |
| --- | --- | --- |
| Look | Its own design | Windows 11 style: sidebar, rounded cards, Windows controls, Segoe UI, light and dark |
| Window | Standard title bar | Its own title bar with the Mica backdrop on Windows 11 22H2 and later |
| Library and player | Part of the Downloads screen, player in a popup | A Library screen of its own with the player beside the list and a Next lecture button |
| Settings | Grouped cards | Windows-style rows with a switch or a choice on each, in two columns |

### Bugs fixed

- **Stop all** and the tray's stop now also cancel lectures that are already downloading.
- An expired or rejected Udemy sign-in now asks you to sign in again, instead of showing an empty course list.
- Error pages from the download server are no longer saved as video files, and every kind of redirect is followed.
- Pausing no longer saves the half-finished file as if it were complete, and resumed files get a correct fingerprint.
- Lectures Udemy sends in an unexpected format are reported as failed, not as cancelled.
- Deleting a lecture also deletes its subtitle files.
- Saving settings no longer opens a new database connection every time.

### Still here from Udeler Reborn

The built-in player with subtitles, **Ctrl K** search across titles and subtitles, scheduled download hours, storing identical files once, the library health check, pinning courses to external drives, vault encryption, Udemy Business sign-in, and English and Greek.

The full list of changes is in the [changelog](CHANGELOG.md).

## All features

- **Choose what to download.** Tick whole sections or single lectures in the download picker.
- **One download per course.** Each course is one job with one progress bar and its own controls; Pause all, Resume all and Stop all act on everything.
- **Resumable downloads.** A paused or interrupted lecture continues from where it stopped, and every finished file is checked against its SHA-256 fingerprint.
- **Patient with bad connections.** Network errors are retried with growing waits before a lecture is marked as failed.
- **Subtitles in your languages.** Save every subtitle Udemy has, or only the languages you choose.
- **Shows its progress.** The course list says how many courses have arrived while it loads, and shows your last list straight away.
- **Update checks.** Tells you when a new version is published on this repository's Releases page.
- **Sort your courses** ten ways. Each card shows the value it is sorted by, and the choice is remembered.
- **Course details like on Udemy**, plus a `Course info.html` page saved with each course.
- **Course updates and archiving.** New lectures are marked as new; lectures an instructor removes stay on disk in an "Archived" section.
- **Library and player** with subtitles, resume and Next lecture.
- **Library search.** **Ctrl K** searches course titles, lecture titles and subtitle text.
- **Speed limit and download hours**, for example only overnight.
- **Deduplicated storage.** Identical files are stored once, and a cleanup task frees space from files nothing uses.
- **Library health check.** Verifies every file and re-downloads damaged ones.
- **External drives.** Pin a course to an external disk or network share; it shows as offline while the drive is unplugged.
- **Vault mode.** Optional AES-256-GCM encryption for downloaded media, with the key kept in your system's credential store.
- **Windows 11 look** in light and dark. English and Greek.

## Where your files go

Courses are saved in `Downloads/Udeler` unless you choose another folder in Settings:

```text
Udeler/
  The Ultimate React Course 2025- React, Next.js, Redux & More/
    Course info.html
    01 - Welcome, Welcome, Welcome!/
      01 - Course Roadmap and Projects (3m) [ID_37350700].mp4
      01 - Course Roadmap and Projects (3m) [ID_37350700]_en_US.vtt
      04 - Read Before You Start! (1m) [ID_37351188].html
      theory-slides-v1.1.pdf
    11 - How React Works Behind the Scenes/
      ...
```

Section folders and lecture files start with Udemy's numbers, so they sort in course order in any file manager. Subtitles sit next to their video, in the languages chosen in Settings, and attachments next to their lecture. A hidden `.blobs` folder holds the video data that identical lectures share.

The app's own data (settings, your encrypted sign-in and its library database) stays in the app's data folder on your system drive, never in the downloads folder:

| System | App data folder |
| --- | --- |
| Windows | `%APPDATA%\Udeler` |
| macOS | `~/Library/Application Support/Udeler` |
| Linux | `~/.config/Udeler` |

## Questions

**Which courses can I download?** Only courses your Udemy account can already watch. Udeler Origin uses your own sign-in.

**Why are some lectures marked "DRM protected"?** Udemy encrypts some videos. Those cannot be saved, and the app skips them.

**Can I keep downloading after closing the window?** Yes. Switch on **Keep running when closed** in Settings; downloads continue from the tray.

**Where is my sign-in stored?** On your computer, encrypted with your system's own data protection.

**How do I update?** The app checks this repository's Releases when it starts and every few hours. When a new version is out, the sidebar shows **Update available**; open **About** and choose **Download**, then install it over the old one. Your sign-in, settings and courses stay. **About** also has **Check for updates**, and Settings can switch the automatic check off.

**Is this allowed?** Udemy's terms do not allow downloading. Use Udeler Origin only for courses you own, for your own offline viewing.

## For developers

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

### Project layout

```text
src/
  main/          Electron main process: Udemy API, download engine, storage, tray, search
  preload/       The typed bridge between the main process and the interface
  renderer/      React interface: screens, the download picker, themes and translations
resources/       App icons (.svg, .png, .ico, .icns)
build/           Packaging resources and Windows Store tiles
```

### Security

- The interface runs with context isolation; file system and network access stay in the main process behind a typed bridge.
- Every bridge channel has a declared risk tier and a rate limit, and calls from embedded frames are refused.
- Udemy API responses are validated with Zod before the app uses them.
- The page runs under a strict Content Security Policy.

## Credits

Udeler Origin builds on [Udeler Reborn](https://github.com/M3rcena/Udeler-Reborn) by M3rcena, which continued the original [Udeler](https://github.com/FaisalUmair/udemy-downloader-gui) by FaisalUmair. Thank you to both projects and their contributors.

## License

MIT. See [LICENSE](LICENSE).
