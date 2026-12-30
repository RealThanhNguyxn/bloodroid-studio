"""Per-user Android tool discovery and setup for the Studio host."""

import fcntl
import platform
import sys
import tarfile
import hashlib
import html
from http.client import HTTPException
import os
from pathlib import Path
import re
import shutil
import subprocess
from tempfile import TemporaryDirectory, TemporaryFile, mkdtemp
from urllib.request import urlopen
import xml.etree.ElementTree as ET
from zipfile import BadZipFile, ZipFile


def _root():
    data = Path(os.environ.get("XDG_DATA_HOME", ""))
    if not data.is_absolute():
        data = Path.home() / ".local/share"
    return data / "bloodroid-studio"


def device_sdks():
    """ADB and the optional emulator can be installed in different SDKs."""
    yield _root() / "android-sdk"
    for key in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        folder = Path(os.environ.get(key, "")).expanduser()
        if folder.is_absolute():
            yield folder
    home = Path.home()
    if sys.platform == "darwin":
        yield home / "Library/Application Support/bloodroid-studio/android-sdk"
        yield home / "Library/Android/sdk"
    yield home / "Android/Sdk"


def _adb_candidates():
    """Recheck standard locations on every refresh, independent of JDK/Gradle."""
    home = Path.home()
    yield _root() / "platform-tools/adb"
    if sys.platform == "darwin":
        yield home / "Library/Application Support/bloodroid-studio/platform-tools/adb"
    for sdk in device_sdks():
        yield sdk / "platform-tools/adb"
    yield home / "platform-tools/adb"
    for folder in os.environ.get("PATH", "").split(os.pathsep):
        if Path(folder).is_absolute():
            yield Path(folder) / "adb"
    if sys.platform == "darwin":
        for prefix in ("/opt/homebrew", "/usr/local"):
            yield Path(prefix) / "bin/adb"
            yield Path(prefix) / "share/android-platform-tools/adb"
            yield Path(prefix) / "share/android-sdk/platform-tools/adb"
            yield from sorted(Path(prefix).glob("Caskroom/android-platform-tools/*/platform-tools/adb"), reverse=True)


def adb_path():
    return next((str(p) for p in _adb_candidates() if p.is_file() and os.access(p, os.X_OK)), None)


def adb_problem():
    unavailable = next((p for p in _adb_candidates() if p.is_file()), None)
    if unavailable:
        return f"ADB cannot run at {unavailable}. Install Platform Tools to repair device access."
    return "adb not found. Install Platform Tools to connect a phone."


def _jdk():
    # Prefer the packaged JDK even if the desktop inherited a stale JAVA_HOME.
    candidates = [Path("/usr/lib/jvm/java-17-openjdk-amd64")]
    if sys.platform == "darwin":
        candidates = [_root() / "jdk-17/Contents/Home",
                      Path("/Applications/Android Studio.app/Contents/jbr/Contents/Home")]
        candidates.extend(Path("/Library/Java/JavaVirtualMachines").glob("*/Contents/Home"))
    if os.environ.get("JAVA_HOME"):
        candidates.append(Path(os.environ["JAVA_HOME"]))
    javac = shutil.which("javac")
    if javac:
        candidates.append(Path(javac).resolve().parents[1])
    for home in candidates:
        try:
            version = (home / "release").read_text().split('JAVA_VERSION="')[1].split('"')[0]
            if (17 <= int(version.split(".")[0]) <= 22 and
                    all(shutil.which(home / "bin" / name) for name in ("java", "javac", "keytool"))):
                return home
        except (OSError, IndexError, ValueError):
            continue


def _build_tools(folder):
    return all(shutil.which(folder / name) for name in ("aapt", "aapt2", "apksigner", "zipalign", "d8"))


def _full_sdk(sdk):
    # 34.0.0 is AGP 8.7.3's default even with compileSdk 35.
    return ((sdk / "platforms/android-35/android.jar").is_file()
            and (sdk / "platforms/android-35/core-for-system-modules.jar").is_file()
            and _build_tools(sdk / "build-tools/34.0.0")
            and bool(shutil.which(sdk / "platform-tools/adb")))


def _sdk():
    import android_build

    managed = _root() / "android-sdk"
    if _full_sdk(managed) and _build_tools(managed / "build-tools/35.0.0"):
        return managed
    return next((p for p in android_build._sdks() if p != managed and _full_sdk(p)), None)


def _distribution_ready(destination, program, spec):
    return (shutil.which(destination / "bin" / program)
            and (destination / (".verified-" + spec[2])).is_file()
            and (program != "gradle" or (destination / "lib/gradle-launcher-8.9.jar").is_file()))


def gradle_path():
    """Only the verified Studio distribution, after dependency setup succeeds."""
    distribution = _root() / "gradle-8.9"
    if ((_root() / "gradle-home/.agp-8.7.3-ready").is_file()
            and _distribution_ready(distribution, "gradle", _GRADLE) and _jdk() and _sdk()):
        return str(distribution / "bin/gradle")
    return None


def _environment(sdk, jdk):
    paths = [jdk / "bin", _root() / "gradle-8.9/bin", sdk / "platform-tools"]
    path = os.environ.get("PATH", os.defpath).split(os.pathsep)
    return dict(ANDROID_HOME=str(sdk), ANDROID_SDK_ROOT=str(sdk), JAVA_HOME=str(jdk),
                GRADLE_USER_HOME=str(_root() / "gradle-home"),
                PATH=os.pathsep.join(dict.fromkeys([*map(str, paths), *path])))


def configure():
    """Expose available tools to the host without changing the login environment."""
    # Finder launches do not inherit terminal paths. Resolve standalone
    # JDKs and adb as well as installations managed by Studio.
    if sys.platform != "darwin":
        if gradle_path():
            os.environ.update(_environment(_sdk(), _jdk()))
        return
    jdk = _jdk()
    sdk = _sdk()
    if jdk:
        os.environ.update(JAVA_HOME=str(jdk))
    if not sdk:
        import android_build
        sdk = next((s for s in android_build._sdks() if shutil.which(s / "platform-tools/adb")), None)
    if sdk:
        os.environ.update(ANDROID_HOME=str(sdk), ANDROID_SDK_ROOT=str(sdk))
    paths = ([str(jdk / "bin")] if jdk else []) + ([str(sdk / "platform-tools")] if sdk else [])
    os.environ["PATH"] = os.pathsep.join(dict.fromkeys(paths + os.environ.get("PATH",os.defpath).split(os.pathsep)))
    if gradle_path():
        os.environ.update(_environment(_sdk(), jdk))


def status():
    """Offline and read-only. Never execute programs from a project or PATH."""
    import android_build
    try:
        import kotlin_tools
        kotlin = kotlin_tools.ready()
    except (ImportError, OSError):
        kotlin = False

    try:
        platform = android_build._platform()
    except RuntimeError:
        platform = None
    java = bool((sys.platform != "darwin" or _jdk()) and platform
                and all(shutil.which(name) for name in ("java", "javac", "keytool"))
                and all(android_build._tool(name) for name in ("aapt", "apksigner", "zipalign"))
                and any(android_build._tool(name) for name in ("d8", "dx", "dalvik-exchange")))
    adb = adb_path()
    sdk = _sdk()
    gradle = bool(gradle_path())
    details = [f"ADB: {adb or adb_problem()}",
               f"Java platform: {platform or 'missing'}",
               f"Android SDK 35: {sdk or 'setup needed'}",
               "Gradle 8.9 + Android plugin 8.7.3: " + ("ready" if gradle else "setup needed")]
    return dict(java=java, kotlin=bool(kotlin), gradle=gradle, adb=bool(adb), details="\n".join(details))


_REPO = "https://dl.google.com/android/repository/"
_TERMS = "https://developer.android.com/studio/terms?hl=en"
_LICENSE = "android-sdk-license"
_PACKAGES = ("platforms;android-35", "build-tools;34.0.0", "build-tools;35.0.0", "platform-tools")
_DOWNLOAD_TERMS = "f9cfb05d7f81b0de94e757d21ecba55f011a16acec83afda2744649f01aab54a"
_PACKAGE_TERMS = "1f8729233617b193fd619213792ae16a41b95d2bbbf525dfe66998252ba68b16"
_GRADLE = ("https://services.gradle.org/distributions/gradle-8.9-bin.zip", 136114148,
           "d725d707bfabd4dfdc958c624003b3c80accc03f7037b5122c4b1d0ef15cecab")
_CLI = (_REPO + "commandlinetools-linux-13114758_latest.zip", 164760899,
        "7ec965280a073311c339e571cd5de778b9975026cfcbe79f2b1cdcb1e15317ee")
if sys.platform == "darwin":
    _CLI = (_REPO + "commandlinetools-mac-13114758_latest.zip", 143250852,
            "5673201e6f3869f418eeed3b5cb6c4be7401502bd0aae1b12a29d164d647a54e")


# Google stable r37.0.3 sizes from repository2-3.xml, SHA-256 from the
# Homebrew android-platform-tools cask. Never execute a floating latest URL.
_PLATFORM_TOOLS = {
    "darwin": (_REPO + "platform-tools_r37.0.3-darwin.zip", 16597626,
               "df21339b9371fef9b19264404338dc686f59a88a1dce634b963da344909001d6"),
    "linux": (_REPO + "platform-tools_r37.0.3-linux.zip", 9571024,
              "214548146cadb2ca3508143d8a1d4be4c59de5bb837253e3ede89ed74cf450d1"),
}
_PLATFORM_PAGE = "https://developer.android.com/tools/releases/platform-tools?hl=en"
_PLATFORM_TERMS = "3e871d81666405886a98eed9c2c6bc5f51b69f4bfd43876f8806428f018fb60e"


def platform_terms():
    page = _metadata(_PLATFORM_PAGE)
    host = "darwin" if sys.platform == "darwin" else "linux"
    section = page.partition(f'platform-tools-latest-{host}.zip')
    body = section[0].rpartition('<div class="dialog-content-stretch sdk-terms">')[2].partition("</div>")[0]
    terms = html.unescape(re.sub("<[^>]+>", "", body)).strip()
    if not section[1] or hashlib.sha256(terms.encode()).hexdigest() != _PLATFORM_TERMS:
        raise RuntimeError("Platform Tools terms could not be verified. Check for a Studio update.")
    return f"Android SDK Platform Tools\n{_PLATFORM_PAGE}\n\n{terms}"


def _install_adb(stage):
    spec = _PLATFORM_TOOLS.get(sys.platform)
    if not spec:
        raise RuntimeError("No Platform Tools download for this operating system.")
    # Reverify exactly the text that the host displayed for this component.
    platform_terms()
    archive = stage / "platform-tools.zip"
    _download(spec, archive)
    with ZipFile(archive) as bundle:
        for name in bundle.namelist():
            if not name.startswith("platform-tools/") or ".." in Path(name).parts:
                raise RuntimeError("Invalid Platform Tools archive path")
        bundle.extractall(stage)
    source = stage / "platform-tools"
    adb = source / "adb"
    if not adb.is_file():
        raise RuntimeError("Platform Tools download is missing adb.")
    # zipfile does not preserve executable mode on macOS or Linux.
    adb.chmod(0o755)
    check = subprocess.run([adb, "version"], cwd=stage, timeout=10, stdin=subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    if check.returncode or "Android Debug Bridge version" not in check.stdout:
        raise RuntimeError("ADB could not run on this computer. " + check.stdout[-512:])
    target = _root() / "platform-tools"
    if target.exists():
        backup = Path(mkdtemp(prefix="previous-adb-", dir=_root())) / "platform-tools"
        target.rename(backup)
    source.rename(target)
    return dict(ok=True, log=f"{check.stdout.splitlines()[0]}\nADB ready. Unlock your phone and allow USB debugging.")


def _metadata(url):
    with urlopen(url, timeout=30) as response:
        data = response.read(4 * 1024 * 1024)
    return data.decode("utf-8")


def _agreements():
    # The download dialog and sdkmanager currently use different agreements.
    # Pin both across the UI review and the installer's separate process.
    page = _metadata(_TERMS)
    body = page.partition('<div class="sdk-terms">')[2].partition("</div>")[0]
    download = html.unescape(re.sub("<[^>]+>", "", body)).strip()
    repo = ET.fromstring(_metadata(_REPO + "repository2-3.xml"))
    terms = repo.findtext(f"license[@id='{_LICENSE}']", "")
    if (hashlib.sha256(download.encode()).hexdigest() != _DOWNLOAD_TERMS or
            hashlib.sha256(terms.encode()).hexdigest() != _PACKAGE_TERMS):
        raise RuntimeError("Android SDK terms changed or could not be verified. Check for a Studio update.")
    for name in ("cmdline-tools;19.0", *_PACKAGES):
        stable = repo.findall(f"remotePackage[@path='{name}']/channelRef[@ref='channel-0']/..")
        if len(stable) != 1 or [x.get("ref") for x in stable[0].findall("uses-license")] != [_LICENSE]:
            raise RuntimeError(f"Cannot verify the license for {name}. Setup stopped.")
    return download, terms


def license_text():
    """Fetch the full plain text for display before requesting affirmative consent."""
    download, terms = _agreements()
    return (f"1. Android command-line tools download\n{_TERMS}\n\n{download}\n\n"
            f"2. Android SDK packages\n{_REPO}repository2-3.xml\n\n{terms}")


def _download(spec, archive):
    url, size, checksum = spec
    label = url.rsplit("/", 1)[-1]
    print(f"Downloading {label} ({size // 1000000} MB)", flush=True)
    digest = hashlib.sha256()
    count = 0
    with urlopen(url, timeout=60) as response, archive.open("wb") as target:
        while chunk := response.read(1024 * 1024):
            count += len(chunk)
            if count > size:
                raise RuntimeError(f"Unexpected size for {label}")
            target.write(chunk)
            digest.update(chunk)
            if count % (16 * 1024 * 1024) == 0:
                print(f"{label} {count * 100 // size}%", flush=True)
    if count != size or digest.hexdigest() != checksum:
        raise RuntimeError(f"SHA-256 verification failed for {label}. Retry setup.")


def _distribution(spec, stage, prefix, destination, program):
    """Extract only after verification. A cancelled transfer never appears installed."""
    entry = destination / "bin" / program
    if _distribution_ready(destination, program, spec):
        return entry
    archive = stage / "download.zip"
    _download(spec, archive)
    with ZipFile(archive) as bundle:
        for name in bundle.namelist():
            if not name.startswith(prefix + "/") or ".." in Path(name).parts:
                raise RuntimeError("Invalid archive path")
        bundle.extractall(stage)
    archive.unlink()
    source = stage / prefix
    for tool in (source / "bin").iterdir():
        tool.chmod(0o755)
    (source / (".verified-" + spec[2])).touch()
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        destination.rename(stage / ("previous-" + prefix))
    source.rename(destination)
    return entry


def _run(args, cwd, env):
    # Never pipe answers to package managers, including for subsequent prompts.
    with TemporaryFile() as log:
        result = subprocess.run(args, env=env, cwd=cwd, timeout=1200,
                                stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        log.seek(max(0, log.tell() - 16384))
        tail = log.read().decode(errors="replace")
    if "accept? (y/n)" in tail.lower() or "license not accepted" in tail.lower():
        raise RuntimeError("Additional Android SDK terms requested. No additional terms were accepted.")
    if result.returncode:
        raise RuntimeError(f"{Path(args[0]).name} failed ({result.returncode})\n{tail}")


def _install_sdk(stage, jdk, terms):
    sdk = stage / "android-sdk"
    manager = _distribution(_CLI, stage, "cmdline-tools", sdk / "cmdline-tools/19.0", "sdkmanager")
    # sdkmanager identifies accepted terms by SHA-1 of the exact UTF-8 text.
    # This isolated, fresh SDK never inherits consent for other agreements.
    licenses = sdk / "licenses"
    licenses.mkdir()
    receipt = hashlib.sha1(terms.encode(), usedforsecurity=False).hexdigest()
    (licenses / _LICENSE).write_text(receipt + "\n", encoding="ascii")
    android_user = stage / "android-user"
    android_user.mkdir()
    env = dict(os.environ, **_environment(sdk, jdk), ANDROID_USER_HOME=str(android_user))
    print("Installing Android SDK 35, Build Tools 34 and 35, and Platform Tools…", flush=True)
    _run([manager, f"--sdk_root={sdk}", "--channel=0", "--install", *_PACKAGES], stage, env)
    if not _full_sdk(sdk) or not _build_tools(sdk / "build-tools/35.0.0"):
        raise RuntimeError("SDK Manager skipped required packages. Check network access and retry setup.")
    target = _root() / "android-sdk"
    if target.exists():
        # Keep any local packages from an incomplete SDK outside the cleanup area.
        backup = Path(mkdtemp(prefix="previous-sdk-", dir=_root())) / "android-sdk"
        target.rename(backup)
        print(f"Previous Android SDK preserved at {backup}", flush=True)
    sdk.rename(target)
    return target


_JDK_RELEASE = "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.21.1%2B2/"
_TEMURIN = {
    "arm64": (_JDK_RELEASE + "OpenJDK17U-jdk_aarch64_mac_hotspot_17.0.21.1_2.tar.gz", 186220273,
              "2a88ccb044a8fb00957be93245da6357c11b55717511509d147cbcc5d93b2109"),
    "x86_64": (_JDK_RELEASE + "OpenJDK17U-jdk_x64_mac_hotspot_17.0.21.1_2.tar.gz", 180911434,
               "63a1469b52a8063a9f70e539f815093f3a33ef71e6f901b5f43545dbe4e72858"),
}


def _install_jdk(stage):
    archive = stage / "jdk.tar.gz"
    _download(_TEMURIN[platform.machine()], archive)
    unpack = stage / "temurin"
    unpack.mkdir()
    with tarfile.open(archive, "r:gz") as tar:
        tar.extractall(unpack, filter="data")
    archive.unlink()
    source, = unpack.glob("jdk-*/Contents/Home")
    if not all(shutil.which(source / "bin" / tool) for tool in ("java", "javac", "keytool", "jdb")):
        raise RuntimeError("Incomplete JDK download")
    target = _root() / "jdk-17"
    if target.exists():
        raise RuntimeError("Incomplete existing JDK in " + str(target))
    source.parents[1].rename(target)
    return target / "Contents/Home"


def _install_gradle(stage):
    print("Verifying Android SDK terms…", flush=True)
    _, terms = _agreements()
    jdk = _jdk()
    if not jdk and sys.platform == "darwin":
        jdk = _install_jdk(stage)
    if not jdk:
        raise RuntimeError("Missing compatible JDK. Repair the Bloodroid Studio installation.")
    sdk = _sdk() or _install_sdk(stage, jdk, terms)
    gradle = _distribution(_GRADLE, stage, "gradle-8.9", _root() / "gradle-8.9", "gradle")
    env = dict(os.environ, **_environment(sdk, jdk))
    print("Downloading Android Gradle Plugin 8.7.3 and Kotlin plugin 2.1.21 dependencies…", flush=True)
    project = stage / "project"
    project.mkdir()
    for name in ("settings.gradle", "build.gradle"):
        shutil.copyfile(Path(__file__).resolve().parent / "setup" / name, project / name)
    _run([gradle, "--no-daemon", "--max-workers=2", "--console=plain", "studioDependencies"], project, env)
    cache = Path(env["GRADLE_USER_HOME"])
    cache.mkdir(exist_ok=True)
    (cache / ".agp-8.7.3-ready").touch()


def install(component, accept_license=False):
    """Run from a worker. Only the host's explicit consent action may pass True."""
    try:
        if component == "kotlin":
            import kotlin_tools
            return kotlin_tools.install()
        if component not in ("adb", "gradle"):
            return dict(ok=False, log="Unknown tool setup component.")
        if accept_license is not True:
            return dict(ok=False, log="Review and accept the Android SDK terms before setup.")
        root = _root()
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        with (root / ".sdk.lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return dict(ok=False, log="Android SDK setup is already running.")
            # A cancelled subprocess may have left a partial archive.
            for item in root.glob(".sdk-stage-*"):
                if item.is_dir() and not item.is_symlink():
                    shutil.rmtree(item)
            with TemporaryDirectory(prefix=".sdk-stage-", dir=root) as stage:
                if component == "adb":
                    return _install_adb(Path(stage))
                _install_gradle(Path(stage))
            if not gradle_path():
                raise RuntimeError("Incomplete Gradle installation. Retry setup.")
        configure()
        return dict(ok=True, log="Android SDK 35 and Gradle 8.9 are ready.")
    except (OSError, ValueError, RuntimeError, ImportError, ET.ParseError, HTTPException,
            BadZipFile, tarfile.TarError, subprocess.TimeoutExpired) as error:
        return dict(ok=False, log=f"Tool setup failed. {error}")
