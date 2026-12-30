# Install Bloodroid Studio on Ubuntu

Use Ubuntu 24.04 Desktop on an Intel or AMD 64-bit machine. The installer is a single `bloodroid-studio_<version>_amd64.deb` file. An internet connection is needed for Ubuntu to fetch missing packages from its Main and Universe repositories.

1. Open the downloaded Debian package with Ubuntu's App Center. Select **Install** and authenticate when Ubuntu asks.
2. Open **Bloodroid Studio** from Applications. The welcome screen shows which tools are ready.
3. Select **New project**, leave **Java · XML** selected and choose **Create project**. Studio suggests a directory under **BloodroidProjects** in your home folder.
4. Click **Build**. Review the project trust prompt and confirm for the project you just created. The Build panel shows the verified debug APK path under `app/build/outputs/apk/debug/`.

The first Java/XML build works offline after installation. Ubuntu supplies Python, OpenJDK 17, Android platform 23, build tools, the DEX compiler and ADB. The installer also supplies the prerequisites for the optional local virtual device. No separate Node.js, LLVM or Blood compiler installation is needed.

Choose **Manage tools** for Kotlin, the modern Android SDK and Gradle, or the virtual device. Studio asks before downloading these components. Review the terms displayed for the SDK before deciding whether to continue. [Android tool setup](setup.md) explains the downloads and storage requirements. Managed tools are kept separately from projects in `~/.local/share/bloodroid-studio`, or under `XDG_DATA_HOME` when configured.

## For package maintainers

Use a Linux x86-64 build machine with the project's native build prerequisites, Node.js 22.12 or newer, npm, GNU coreutils and dpkg. Build from the integrated sources with the setup modules and guest programs present.

```sh
npm ci
npm run test:electron
npm run package:deb
```

The last command builds the native tools, stages the Electron runtime and writes the archive under `dist/`. It runs without root. The package contains a desktop entry, a 256 px icon, a command symlink in `/usr/bin` and the application in `/opt/bloodroid-studio`. The Chromium sandbox helper is installed as root-owned mode 4755. No maintainer script changes host security policy or downloads additional software.

For verification, use a fresh Ubuntu 24.04 test system. Install the local archive through APT with recommendations disabled to check the declared dependencies. As an ordinary user, run `python3 tests/installer_smoke.py` from the source checkout or copy just that file to the test system. The check uses a temporary home, clears inherited development settings, checks the installed host's welcome state, creates a Java project, builds it and verifies its APK signature. It does not start a guest or install any optional components.

### Reference measurements

An integrated 0.1.0 build with Electron 45.8.3 and five native Blood executables was installed with APT into a minimal Ubuntu 24.04 amd64 root with Main and Universe enabled. The archive was **95.1 MiB** and the installed package occupied **265.7 MiB**. APT reported 411 MB of archives including the local package and 1,302 MB of additional disk space with dependencies. Existing desktop installations can reuse installed libraries. These figures exclude optional downloads, projects and user caches.

In the installed app, an ordinary user opened the desktop entry under Xvfb at 1600 × 1000 with only loopback networking available. The renderer ran with seccomp filtering and no-new-privileges enabled. Creating a Java/XML project through the welcome screen and clicking Build produced an APK that passed signature verification for v1, v2 and v3.

On a four-vCPU AMD EPYC 9V74 VM with 31 GiB of RAM, seven warm launches took 404–545 ms with a **435 ms median**. A temporary local Playwright probe timed execution from launching the desktop binary until the welcome screen was visible, Java was marked ready and two animation frames had elapsed. In a separate launch without the probe, the idle process tree used **254.6 MiB PSS** and 127.9 MiB private memory about five seconds after launch. The measurement includes the Python host and sandbox helper, and excludes Xvfb. These tests used APT and the installed desktop entry directly. They did not exercise the App Center interface, optional tool downloads or device deployment.
