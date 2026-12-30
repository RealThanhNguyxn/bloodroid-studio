# Install Bloodroid Studio on Ubuntu

Use Ubuntu 24.04 Desktop on an Intel or AMD 64-bit machine. The installer is a single `bloodroid-studio_<version>_amd64.deb` file. An internet connection is needed for Ubuntu to fetch missing packages from its Main and Universe repositories.

1. Open the downloaded Debian package with Ubuntu's App Center. Select **Install** and authenticate when Ubuntu asks.
2. Open **Bloodroid Studio** from Applications. The welcome screen shows which tools are ready.
3. Select **New project**, leave **Java · XML** selected and choose **Create project**. Studio suggests a directory under **BloodroidProjects** in your home folder.
4. Click **Build**. Review the project trust prompt and confirm for the project you just created. The Build panel shows the verified debug APK path under `app/build/outputs/apk/debug/`.

The first Java/XML build works offline after installation. Ubuntu supplies OpenJDK 17, Android platform 23, build tools, the DEX compiler and ADB. The installer also supplies the prerequisites for the optional local virtual device. No separate Node.js, LLVM or Blood compiler installation is needed.

Choose **Manage tools** for Kotlin, the modern Android SDK and Gradle, or the virtual device. Studio asks before downloading these components. Review the terms displayed for the SDK before deciding whether to continue. [Android tool setup](setup.md) explains the downloads and storage requirements. Managed tools are kept separately from projects in `~/.local/share/bloodroid-studio`, or under `XDG_DATA_HOME` when configured.

## For package maintainers

Use a Linux x86-64 build machine with the project's native build prerequisites, Node.js 22.12 or newer, npm, GNU coreutils and dpkg. Build from the integrated sources with the setup modules and guest programs present.

```sh
npm ci
npm run test:electron
npm run package:deb
```

The last command builds the native tools, stages the Electron runtime and writes the archive under `dist/`. It runs without root. The package contains a desktop entry, a 256 px icon, a command symlink in `/usr/bin` and the application in `/opt/bloodroid-studio`. The Chromium sandbox helper is installed as root-owned mode 4755. No maintainer script changes host security policy or downloads additional software.

For verification, use a fresh Ubuntu 24.04 test system. Install the local archive through APT with recommendations disabled to check the declared dependencies. As an ordinary user, run `sh tests/installer-smoke.sh` from the source checkout or copy just that file to the test system. The check uses a temporary home, clears inherited development settings, checks the installed router's welcome state, creates a Java project, builds it and verifies its APK signature. It does not start a guest or install any optional components.
