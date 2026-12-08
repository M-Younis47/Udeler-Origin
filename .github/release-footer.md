
## Download

| System | Download the file ending in |
| --- | --- |
| Windows, installer | `-windows-setup.exe` |
| Windows, no install needed | `-windows-portable.exe` |
| macOS, Apple Silicon (M1 and later) | `-macos-arm64.dmg` |
| macOS, Intel | `-macos-x64.dmg` |
| Linux, any distribution | `.AppImage` |
| Debian, Ubuntu, Mint | `.deb` |
| Fedora, openSUSE | `.rpm` |

**Windows** may show "Windows protected your PC" because the app is not code-signed. Choose **More info**, then **Run anyway**.

**macOS** may say the app is damaged because it is not notarized by Apple. After copying it to Applications, run `xattr -cr "/Applications/Udeler Origin.app"` in Terminal once.

**Linux AppImage**: make it executable with `chmod +x` and run it.

Udeler Origin is for courses you own. It builds on [Udeler Reborn](https://github.com/M3rcena/Udeler-Reborn) by M3rcena, a continuation of the original [Udeler](https://github.com/FaisalUmair/udemy-downloader-gui) by FaisalUmair.
