# Android tool setup on Ubuntu 24.04 x86_64

Install the Bloodroid Studio Debian package and open Studio. The Ubuntu package
manager supplies the JDK, Android platform and build tools for direct Java/XML
builds, and ADB. These builds work without a download from Studio.

Use Studio's setup panel for optional tools. Choose Kotlin for direct Kotlin/XML
builds, or install the Android SDK and Gradle for projects using the Android
Gradle Plugin. Neither choice requires a shell, a separate installer, or a
change to your login environment.

![Installed and optional components in Studio setup](setup.png)

## Android SDK and Gradle

1. Review the two agreements shown in Studio. Google publishes separate
   [download terms](https://developer.android.com/studio/terms?hl=en) and
   [SDK package terms](https://dl.google.com/android/repository/repository2-3.xml).
   Declining leaves direct Java builds available.
2. If you agree to both, confirm each agreement and start the download. Allow
   about 500 MB for the tool archives plus roughly 200 MB for the Gradle
   dependency cache. Extraction and local build caches require additional disk
   space. Keep the network connected until setup reports success.
3. Build your project normally. Studio activates the tools for its own process
   and future launches. A project's Gradle wrapper can select its own Gradle
   version. Other projects may require further dependencies on first build.

Studio checks existing Android SDK locations, including the standard Android
SDK in your home folder. It can reuse a complete API 35 SDK with Platform Tools
and Build Tools 34.0.0. Otherwise it creates a private SDK with API 35, Platform
Tools and both 34.0.0 and 35.0.0 Build Tools. Version 34.0.0 is the
[default for Android Gradle Plugin 8.7.3](https://developer.android.com/build/releases/agp-8-7-0-release-notes).
Studio uses its own Gradle 8.9 distribution for projects without a wrapper.
An older system Gradle cannot activate this mode.

## Storage and downloads

Managed tools live under `$XDG_DATA_HOME/bloodroid-studio` or
`~/.local/share/bloodroid-studio`. Studio keeps its SDK in `android-sdk`,
Gradle in `gradle-8.9`, and the Gradle cache in `gradle-home`. Direct Kotlin
tools use a separate `kotlin` directory. Studio leaves existing external SDK
licenses, system tools, and shell startup files alone.

- Studio verifies the [Gradle binary distribution](https://gradle.org/release-checksums/)
  and Google's Linux command-line tools 19.0 archive against pinned SHA-256
  checksums before extraction. Downloads use Gradle's distribution service
  and GitHub redirects, and Google's Android repository.
- Studio checks both agreements against their expected text before display
  and again before installation. Only an explicit opt-in records the exact
  SDK package agreement in the new SDK. Google's SDK Manager installs
  the named stable packages with standard input closed. Studio supplies no
  answers to further prompts.
- A bundled Gradle project resolves Android Gradle Plugin 8.7.3, Linux AAPT2,
  and Kotlin 2.1.21 plugin, compiler and runtime dependencies through Google
  Maven, Maven Central and the Gradle Plugin Portal. This step runs in a
  temporary directory without evaluating your project.

## If setup stops

Retry from Studio after a network interruption or disk space error. A retry
cleans interrupted downloads and can reuse the verified distribution, complete
SDK and cached dependencies. Studio preserves a replaced, incomplete private
SDK under a `previous-sdk-` directory. If Google changes the terms or requests
an additional agreement, setup stops. Check for an updated Studio package
before trying again.
