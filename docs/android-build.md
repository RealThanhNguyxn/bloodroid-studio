# Android debug builds

![Kotlin activity and live XML preview in Electron](kotlin.png)

## Getting started in Studio

The Ubuntu package supplies the Java and Android tools needed to build a
Java/XML app immediately. Choose **Java** or **Kotlin** when creating a project.
Both start from the same timer layout, resources and launcher manifest, with
the activity written in the selected language.

For Kotlin, confirm the first download in Studio's setup screen. Studio retrieves
about 82 MB of Kotlin 2.1.21 compiler and runtime jars from Maven Central and
D8 from Google Maven (R8 8.7.18). It checks each file's size and pinned SHA-256
digest before installing it in your user account. Retrying setup reuses verified
files. Creating or editing a Kotlin project requires no downloads. Once setup
finishes, the direct build also works offline.

Use Studio's Android SDK and Gradle setup for projects with dependencies,
variants, custom source sets, manifest merging or newer APIs. Review the SDK
license in Studio before installing those components. Build only projects you
trust, since Gradle executes project scripts.

## How Studio selects the builder

- A project's own Gradle wrapper takes precedence. Otherwise Studio uses its
  managed Gradle installation for a project with Gradle settings once the SDK
  and plugin setup is ready. The generated project uses Android Gradle Plugin
  8.7.3, compile and target SDK 35 and minimum SDK 23. Kotlin projects add the
  Kotlin Android 2.1.21 plugin. A Gradle build runs `:app:assembleDebug` and
  may download dependencies. If Gradle fails, Studio reports the failure.
- Without either Gradle option, Studio builds a single app directly. It reads
  the manifest and simple Gradle literals for namespace, application ID, API
  levels and versions. It stages a private manifest, generates resources with
  `aapt` and compiles sources under `app/src/main/java` and `app/src/main/kotlin`.
  Kotlin reads Java declarations, including the generated resource IDs. Then
  `javac` compiles Java against the Kotlin output. Both target Java 8 bytecode.
  D8 converts Kotlin apps and the Kotlin standard library to DEX. Java apps use
  D8 or Ubuntu's `dx`. Studio packages assets, aligns and signs the APK, and
  replaces the previous output only after verification.

Direct builds use the installed platform jar. Ubuntu's default Android 23 jar
lacks newer APIs such as Java streams. D8 may warn about interfaces referenced
by the Kotlin standard library's stream helpers even for apps that do not use
them. Use managed Gradle for newer APIs, core library desugaring, or distinct
namespace and application ID values.

Both paths verify the signature with `apksigner` and read launcher metadata
from the APK with `aapt`. The output is `app/build/outputs/apk/debug/app-debug.apk`.
Studio uses Android's standard debug key at `~/.android/debug.keystore`, generating
it privately when needed. Keep the key outside version control. These builds
are for local debugging.

## Host integration and tests

The native Blood core supplies template paths. `create_project` writes into
a new or empty directory. Its optional fourth argument defaults to `"java"`.
Call the synchronous installer and builder on a worker thread or process.

```python
from pathlib import Path
from android_build import create_project, build_project

root = Path.home() / "BloodroidProjects" / "Clock"
create_project(root, "Clock", "org.example.clock", language="kotlin")
result = build_project(root)
print(result["log"])
if result["ok"]:
    print(result["apk"], result["package"], result["activity"])
```

The host calls `tool_setup.configure()` at startup and after setup. For Kotlin,
`kotlin_tools.ready()` checks local files only. The setup action calls
`kotlin_tools.install()` after confirmation. Files live under
`$XDG_DATA_HOME/bloodroid-studio/kotlin/2.1.21` with a default data directory
of `~/.local/share`. The installer has no system-wide writes.

On success, `apk` is absolute, `package` is the built application ID and
`activity` is the fully qualified launcher name or empty if none is declared.
On failure, `ok` is false and all three strings are empty. Only deploy from a
successful result. An older APK may still exist on disk. The runner keeps the
last 64 KiB of command output and limits the result log to 65,536 characters.
Gradle gets ten minutes and each SDK tool gets two minutes.

For contributors, build the native core with `./build.sh` and run
`python3 -B -m unittest discover -s tests -p test_android_build.py -v` and
`python3 -B -m unittest discover -s tests -p test_kotlin_tools.py -v`.
Tests use temporary signing keys and no network. The Kotlin APK test requires
the verified compiler cache. Tests that depend on missing tools are skipped.
