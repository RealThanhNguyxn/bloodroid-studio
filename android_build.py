"""Create Java or Kotlin XML Android apps and build debug APKs using local tools."""

import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import subprocess
import time
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape
from zipfile import ZipFile

import kotlin_tools


_KEYWORDS = set("""
abstract assert boolean break byte case catch char class const continue default
do double else enum extends final finally float for goto if implements import
instanceof int interface long native new package private protected public return
short static strictfp super switch synchronized this throw throws transient try
void volatile while true false null
""".split())


def _validate_package(package):
    if (len(package) > 150 or
            not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+", package)
            or _KEYWORDS.intersection(package.split("."))):
        raise ValueError("Expected a Java application ID such as com.example.app")


def create_project(root: Path, name: str, package: str, language: str = "java"):
    """Populate a new or empty directory. Never overwrite an existing project."""
    _validate_package(package)
    if language not in ("java", "kotlin"):
        raise ValueError("Choose Java or Kotlin")
    kotlin = language == "kotlin"
    if kotlin and set(package.split(".")) & set(
            "as fun in is object typealias val var when typeof".split()):
        raise ValueError("Use an application ID without Kotlin keywords")
    if not name.strip() or not name.isprintable():
        raise ValueError("Expected a nonempty, printable app name")
    root = Path(root)
    if root.is_symlink() or (root.exists() and (not root.is_dir() or any(root.iterdir()))):
        raise FileExistsError("Choose a new or empty project directory")
    base = Path(__file__).resolve().parent
    core = base / "build/core"
    if not core.is_file():
        raise RuntimeError("The native Blood core is missing. Repair the Studio installation.")
    plan = subprocess.check_output([core], input=(b"K" if kotlin else b"P") + package.encode(), timeout=12)
    # Android string quoting preserves whitespace, apostrophes and leading @ / ?.
    label = escape(name.replace("\\", "\\\\").replace('"', '\\"'))
    if name.startswith(("@", "?")) or "'" in name or name != " ".join(name.split()):
        label = f'"{label}"'
    files = []
    for line in plan.decode().splitlines():
        template, relative = line.split()
        path = Path(relative.replace("{packagePath}", package.replace(".", "/")))
        if Path(template).name != template or path.is_absolute() or ".." in path.parts:
            raise ValueError("Invalid path in the Blood project plan")
        text = (base / "template" / template).read_text(encoding="utf-8")
        files.append((path, text.replace("{package}", package).replace("{name}", label)))
    if not files:
        raise ValueError("Empty Blood project plan")
    root.mkdir(parents=True, exist_ok=True)

    def write(relative, text):
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("x", encoding="utf-8") as f:
            f.write(text)

    write(".gitignore", ".gradle/\nbuild/\nlocal.properties\n*.keystore\n*.jks\n")
    write("settings.gradle", """pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = 'AndroidApp'
include ':app'
""")
    plugin = f"    id 'org.jetbrains.kotlin.android' version '{kotlin_tools.VERSION}'\n" if kotlin else ""
    options = "    kotlinOptions { jvmTarget = '1.8' }\n" if kotlin else ""
    write("app/build.gradle", f"""plugins {{
    id 'com.android.application' version '8.7.3'
{plugin}}}

android {{
    namespace '{package}'
    compileSdk 35

    defaultConfig {{
        applicationId '{package}'
        minSdk 23
        targetSdk 35
        versionCode 1
        versionName '1.0'
    }}
{options}}}
""")
    for relative, text in files:
        write(relative, text)


_LOG_LIMIT = 64 * 1024


def _run(args, cwd, timeout=120):
    """Drain output while keeping just the tail, even for a single huge line."""
    end = time.monotonic() + timeout
    tail = bytearray()
    with subprocess.Popen(args, cwd=cwd, stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          start_new_session=True) as proc, selectors.DefaultSelector() as io:
        io.register(proc.stdout, selectors.EVENT_READ)
        try:
            while io.select(max(0, end - time.monotonic())):
                data = os.read(proc.stdout.fileno(), 16384)
                if not data:
                    proc.wait(timeout=max(0, end - time.monotonic()))
                    break
                tail.extend(data)
                del tail[:-_LOG_LIMIT]
                if time.monotonic() >= end:
                    raise subprocess.TimeoutExpired(args, timeout)
            else:
                raise subprocess.TimeoutExpired(args, timeout)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            raise RuntimeError(f"{args[0]} timed out after {timeout}s\n"
                               + tail.decode(errors="replace")) from None
    output = tail.decode(errors="replace")
    if proc.returncode:
        raise RuntimeError(f"{args[0]} exited with {proc.returncode}\n{output}")
    return output


def _sdks():
    for var in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        if os.environ.get(var):
            yield Path(os.environ[var]).expanduser().absolute()
    yield Path.home() / "Library/Android/sdk"
    yield Path.home() / "Android/Sdk"
    yield Path("/usr/lib/android-sdk")


def _versions(paths):
    return sorted(paths, key=lambda p: tuple(map(int, re.findall(r"\d+", p.name))), reverse=True)


def _tool(name):
    for sdk in _sdks():
        for folder in _versions((sdk / "build-tools").glob("*")):
            tool = folder / name
            if tool.is_file() and os.access(tool, os.X_OK):
                return str(tool)
    return shutil.which(name)


def _require(name):
    tool = _tool(name)
    if not tool:
        raise RuntimeError(f"Missing {name}. Check Android SDK build-tools and PATH.")
    return tool


def _gradle_command(root):
    wrapper = root / "gradlew"
    if wrapper.is_file():
        return [str(wrapper)] if os.access(wrapper, os.X_OK) else ["/bin/sh", str(wrapper)]
    # A system Gradle may be too old for AGP or lack a compatible SDK.
    try:
        import tool_setup
    except ModuleNotFoundError as error:
        if error.name != "tool_setup":
            raise
        return []
    gradle = tool_setup.gradle_path()
    if gradle and any(root.glob("settings.gradle*")):
        return [gradle]
    return []


def _inspect(apk):
    if not apk.is_file():
        raise RuntimeError(f"Missing debug APK at {apk}")
    _run([_require("apksigner"), "verify", apk], apk.parent)
    info = _run([_require("aapt"), "dump", "badging", apk], apk.parent)
    package = re.search(r"^package: name='([^']+)'", info, re.M)
    activity = re.search(r"^launchable-activity: name='([^']+)'", info, re.M)
    if not package:
        raise RuntimeError("Cannot read APK application ID")
    return package[1], activity[1] if activity else ""


_ANDROID = "{http://schemas.android.com/apk/res/android}"


def _platform():
    for sdk in _sdks():
        for platform in _versions((sdk / "platforms").glob("android-*")):
            jar = platform / "android.jar"
            if jar.is_file():
                return jar
    raise RuntimeError("Missing android.jar. Set ANDROID_HOME to an SDK with Android platforms.")


def _debug_manifest(app, work):
    # Modern AGP takes the namespace from the build script. Standalone aapt
    # expects it in the manifest, so stage a private copy with the missing fields.
    manifest = ET.parse(app / "src/main/AndroidManifest.xml")
    root = manifest.getroot()
    gradle = next((app / name for name in ("build.gradle", "build.gradle.kts")
                   if (app / name).is_file()), None)
    script = gradle.read_text(encoding="utf-8") if gradle else ""

    def setting(key, default):
        match = re.search(rf"""(?m)^[ \t]*{key}\b[ \t]*=?[ \t]*(?:["']([^"'\n]+)["']|(\d+)\b)""", script)
        return (match[1] or match[2]) if match else default

    package = root.get("package") or setting("namespace", setting("applicationId", ""))
    _validate_package(package)
    if setting("applicationId", package) != package:
        raise ValueError("Use Gradle for a separate namespace and application ID")
    root.set("package", package)
    root.attrib.setdefault(_ANDROID + "versionCode", setting("versionCode", "1"))
    root.attrib.setdefault(_ANDROID + "versionName", setting("versionName", "1.0"))
    sdk = root.find("uses-sdk")
    if sdk is None:
        sdk = ET.Element("uses-sdk")
        root.insert(0, sdk)
    minimum = sdk.attrib.setdefault(_ANDROID + "minSdkVersion", setting("minSdk(?:Version)?", "23"))
    sdk.attrib.setdefault(_ANDROID + "targetSdkVersion", setting("targetSdk(?:Version)?", "35"))
    application = root.find("application")
    if application is None:
        raise ValueError("Missing application in AndroidManifest.xml")
    application.set(_ANDROID + "debuggable", "true")
    manifest.write(work / "AndroidManifest.xml", encoding="utf-8")
    return minimum


def _debug_key():
    # Follow Android's debug convention. Publish a new key only once, even
    # when two builds generate it concurrently.
    home = Path.home() / ".android"
    home.mkdir(exist_ok=True, mode=0o700)
    key = home / "debug.keystore"
    if not key.exists():
        with TemporaryDirectory(dir=home) as tmp:
            _run(["keytool", "-genkeypair", "-keystore", "debug.keystore",
                  "-storepass", "android", "-keypass", "android", "-alias", "androiddebugkey",
                  "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
                  "-dname", "CN=Android Debug,O=Android,C=US"], tmp)
            generated = Path(tmp) / key.name
            generated.chmod(0o600)
            try:
                os.link(generated, key)
            except FileExistsError:
                pass
    return key


def _standalone(app, work, log):
    src = app / "src/main"
    minimum = _debug_manifest(app, work)
    jar = _platform()
    log.append(f"Android SDK • {jar}\n")
    folders = (src / "java", src / "kotlin")
    kotlin = sorted(path for folder in folders for path in folder.rglob("*.kt"))
    sources = sorted(path for folder in folders for path in folder.rglob("*.java"))
    if not kotlin and not sources:
        raise ValueError("Expected Java or Kotlin sources in app/src/main")
    if kotlin and not kotlin_tools.ready():
        raise ValueError("Kotlin tools missing or damaged. Install Kotlin tools in Studio setup, then build again.")
    (work / "gen").mkdir()
    (work / "classes").mkdir()
    assets = ["-A", src / "assets"] if (src / "assets").is_dir() else []
    log.append("Resources • aapt\n")
    _run([_require("aapt"), "package", "-M", "AndroidManifest.xml", "-I", jar,
          "-S", src / "res", *assets, "-J", "gen", "-F", "unsigned.apk"], work)
    sources.extend((work / "gen").rglob("*.java"))
    java_cp = "classes"
    dex_libs = []
    dexer = [_tool("d8")]
    if kotlin:
        jars = kotlin_tools.jars()
        compiler = os.pathsep.join(str(p) for name, p in jars.items() if name != "r8")
        stdlib = jars["kotlin-stdlib"]
        # These short-lived JVMs usually exit before more expensive JIT
        # optimizations pay off. Avoid running a persistent build daemon.
        java = ["java", "-XX:TieredStopAtLevel=1", "-Xmx512m", "-cp"]
        log.append(f"Compile • Kotlin {kotlin_tools.VERSION}\n")
        # The Kotlin compiler reads Java symbols (including R.java). javac
        # then sees the Kotlin output, allowing mixed-source projects.
        log.append(_run([*java, compiler, "org.jetbrains.kotlin.cli.jvm.K2JVMCompiler",
                         "-no-jdk", "-no-stdlib", "-no-reflect", "-jvm-target", "1.8",
                         "-classpath", f"{jar}{os.pathsep}{stdlib}", "-d", "classes",
                         *kotlin, *sources], work))
        java_cp += os.pathsep + str(stdlib)
        dexer = [*java, jars["r8"], "com.android.tools.r8.D8"]
        dex_libs.append(stdlib)
    log.append("Compile • javac\n")
    _run(["javac", "-encoding", "UTF-8", "-proc:none", "-source", "8", "-target", "8",
          "-bootclasspath", jar, "-classpath", java_cp, "-d", "classes", *sources], work)
    if dexer[0]:
        log.append("Dex • d8\n")
        log.append(_run([*dexer, "--lib", jar, "--min-api", minimum, "--output", ".",
                         *(work / "classes").rglob("*.class"), *dex_libs], work))
    else:
        log.append("Dex • dx\n")
        dx = _tool("dx") or _require("dalvik-exchange")
        _run([dx, "--dex", "--output=classes.dex", "classes"], work)
    log.append("Package and align • zipalign\n")
    with ZipFile(work / "unsigned.apk", "a") as archive:
        archive.write(work / "classes.dex", "classes.dex")
        for extra in sorted(work.glob("classes[0-9]*.dex")):
            archive.write(extra, extra.name)
    _run([_require("zipalign"), "4", "unsigned.apk", "aligned.apk"], work)
    log.append("Debug sign • apksigner\n")
    _run([_require("apksigner"), "sign", "--ks", _debug_key(),
          "--ks-key-alias", "androiddebugkey", "--ks-pass", "pass:android",
          "--out", "signed.apk", "aligned.apk"], work)
    return work / "signed.apk"


def build_project(root: Path) -> dict:
    """Build synchronously. Call from a worker thread or process in a UI host."""
    log = []
    try:
        root = Path(root).resolve(strict=True)
        apk = root / "app/build/outputs/apk/debug/app-debug.apk"
        if apk.resolve() != apk:
            raise ValueError("Refusing symlinks in the APK output path")
        command = _gradle_command(root)
        if command:
            log.append("Gradle :app:assembleDebug\n")
            log.append(_run([*command, "--console=plain", ":app:assembleDebug"], root, 600))
            package, activity = _inspect(apk)
        else:
            if not (root / "app/src/main/AndroidManifest.xml").is_file():
                raise ValueError("Missing app/src/main/AndroidManifest.xml")
            apk.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=apk.parent) as tmp:
                signed = _standalone(root / "app", Path(tmp), log)
                package, activity = _inspect(signed)
                signed.replace(apk)
        log.append(f"\nVerified {apk}")
        return dict(ok=True, log="".join(log)[-_LOG_LIMIT:], apk=str(apk),
                    package=package, activity=activity)
    except (OSError, RuntimeError, ValueError, ET.ParseError) as error:
        log.append(str(error))
        return dict(ok=False, log="".join(log)[-_LOG_LIMIT:], apk="", package="", activity="")
