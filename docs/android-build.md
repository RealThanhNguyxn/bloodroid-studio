# Android debug builds

`android_build.py` uses the Python standard library and local command-line tools
on Linux. Run builds on a worker thread or process. Only build trusted projects,
since Gradle executes project scripts.

```python
from pathlib import Path
from android_build import create_project, build_project

root = Path.home() / "Projects" / "Hello"
create_project(root, "Hello", "org.example.hello")  # once, in a new or empty directory
result = build_project(root)
print(result["log"])
if result["ok"]:
    print(result["apk"], result["package"], result["activity"])
```

Run `./build.sh` once before creating projects. The native Blood core supplies
the file plan for the timer app in `template/`. The scaffold adds Gradle settings
and an `app` module around its Java activity, launcher manifest, layout, drawables
and string resources. The display name goes in XML.
The application ID must have at least two Java package segments.

## Choosing the build tool

1. A project `gradlew` takes precedence. With Gradle settings and no wrapper,
   the runner uses `gradle` on PATH. It requests `:app:assembleDebug` and expects
   `app/build/outputs/apk/debug/app-debug.apk`. Gradle errors stop the build.
   The generated project uses Android Gradle Plugin 8.7.3, compile and target SDK
   35 and minimum SDK 23. Supply a compatible Gradle installation, JDK, SDK and
   access to the plugin or a populated Gradle cache. The scaffold omits wrapper
   binaries. Gradle or a project wrapper may download dependencies.
2. With neither command selected, the runner builds a simple Java/XML app
   offline. It stages the manifest, generates resources with `aapt`, compiles
   Java 8 source with `javac`, converts classes with `d8` or `dx`, packages
   assets, aligns the APK and signs it. Only a verified APK replaces the previous
   output. Intermediate files stay in a temporary directory under the build
   output, and the original manifest and sources stay untouched.

The offline path reads a manifest package or a literal Gradle namespace or
application ID. It understands simple SDK and version literals. Use Gradle for
Kotlin, external dependencies, custom source sets, variants, manifest merging,
separate namespace and application ID, or features requiring desugaring with
an older dex compiler. Only APIs in the installed platform jar are available.

## Local tools and signing

Both paths verify the signature with `apksigner` and read package and launcher
metadata using `aapt dump badging`. SDK discovery checks `ANDROID_HOME`,
`ANDROID_SDK_ROOT`, `~/Android/Sdk`, then `/usr/lib/android-sdk`. It prefers
higher numbered build tools and platforms within each SDK, then checks PATH
for executables. Put the JDK tools on PATH.

The offline build was tested with OpenJDK 21 and Ubuntu's
`android-sdk-build-tools`, `android-sdk-platform-23` and `dalvik-exchange`.
The module does not install SDK components or accept licenses. It reuses
`~/.android/debug.keystore` with Android's standard debug credentials or
generates it privately using `keytool`. Keep the key outside version control.
These builds are for local debugging.

## Results and checks

On success, `apk` is absolute, `package` is the built application ID and
`activity` is the fully qualified launcher name or empty if none is declared.
On failure, `ok` is false and all three strings are empty. Only deploy from a
successful result. An older APK may still exist on disk. The runner keeps the
last 64 KiB of command output and limits the result log to 65,536 characters.
Gradle gets ten minutes and each SDK tool gets two minutes.

After building the core, run `python3 -B -m unittest discover -s tests -p test_android_build.py -v`.
The real APK test skips when required tools are unavailable. It uses a temporary
home and checks signing, alignment, assets, launcher metadata, source integrity
and a failed rebuild. Wrapper tests use local scripts and require no downloads.
