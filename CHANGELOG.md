# Changelog

All notable changes to **Udeler Origin** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Update checks. The app looks for a newer release on GitHub when it starts and every six
  hours; when one exists, the sidebar shows "Update available" and About offers a Download
  button that opens the release page. About also has a Check for updates button, and the
  automatic check can be switched off in Settings.

## [3.4.1] - 2026-12-08

### Added

- Choose which subtitle languages to save, in Settings under Skip subtitles. All languages
  stay the default; a lecture without any chosen language is saved without subtitles.
- The course list shows that it is loading: a message with how many courses have arrived,
  and the list from the last visit appears at once while the new one loads.

### Changed

- The app's library database is kept with the app's own data on the system drive
  (`%APPDATA%\Udeler\library` on Windows) instead of in the downloads folder, which now
  holds only your courses. An existing `.manifest.db` moves there on first start, and
  moving the downloads folder in Settings takes its database along.

## [3.4.0] - 2026-12-08

The first release of Udeler Origin, which continues [Udeler Reborn](https://github.com/M3rcena/Udeler-Reborn) 3.3.2.

### Added

- Download picker: the course's Download button opens a list of every section with checkboxes, to download whole sections or single lectures.
- Downloads are grouped by course. Each course is one job with a single progress bar and its own Pause, Resume, Cancel and Retry failed controls.
- A Windows 11 style interface: a left sidebar, rounded cards, Windows controls and the
  Segoe UI font, in dark and light. On Windows the app draws its own title bar, keeping
  only the window buttons, and on Windows 11 22H2 and later the sidebar and title bar
  show the system's Mica backdrop.
- Coloured status pills on courses and lectures (Saved, Downloading, Waiting, Paused, Failed).
- The course page groups lectures into Udemy's sections as cards that open and close, each
  showing how much of it is saved and its length.
- A Library screen of its own, with the saved lectures beside a built-in player that offers
  the next lecture. The library health check moved here.
- The course being downloaded is shown above the course list, with Pause and Resume.
- Course details from Udemy on each course page: subtitle, instructors, rating, students,
  length, last update, language and level, and an "About this course" tab with what you'll
  learn, requirements, who it's for and the description.
- Sort the course list by recently accessed, last updated, recently enrolled, newest,
  title, rating, students, longest, shortest or progress. Each card shows the value it is
  sorted by; courses without a last-update date sort by their publish date.
- Downloading a course saves `Course info.html` in its folder: the same details as a page
  that opens offline in any browser.

### Changed

- The app is now called Udeler Origin.
- Course details open inside the app window instead of a popup.
- Sections and lectures use Udemy's own numbers. Section folders start with the
  section number (`11 - How React Works Behind the Scenes`) and lecture files with
  the lecture number, so the folders match the course page and sort in order.
- Downloads run one at a time, and network errors are retried (resuming the
  partial file) before a lecture is marked as failed.
- The download speed limit is picked from a list (128, 256 and 512 KB/s, 1, 2, 4 and
  8 MB/s, or Unlimited) instead of typed in. A limit saved earlier stays selectable.
- The download hours of a schedule are set inside the Scheduled downloads setting.

### Fixed

- Stop all and the tray's stop now cancel lectures that are already downloading.
- A rejected or expired Udemy sign-in now asks you to sign in again instead of showing an empty library.
- Error pages from the download server are no longer saved as video files; all redirect types are followed.
- Pausing a download no longer saves the half-finished file as complete, and resumed files get a correct fingerprint.
- Lecture data Udemy sends in an unexpected format is reported as a failure instead of a cancel.
- Deleting a lecture also deletes its subtitle files.
- Saving settings no longer opens a new database connection each time.
