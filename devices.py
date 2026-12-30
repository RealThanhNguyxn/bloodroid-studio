"""Android SDK device operations for the Studio host. Call from a worker thread."""

import base64
from contextlib import contextmanager
from contextvars import ContextVar
import os
from pathlib import Path
import re
import shutil
import subprocess
from threading import Thread


VIRTUAL = "@studio"
# ADB controls are request-local, including debugger cleanup from another thread.
_socket_dir = ContextVar("adb_socket_dir", default=None)


@contextmanager
def target(serial):
    from studio_tools import managed
    folder = managed() / "guest" if serial == VIRTUAL else None
    token = _socket_dir.set(folder)
    try:
        yield "127.0.0.1:15555" if folder else serial
    finally:
        _socket_dir.reset(token)


def _transport():
    folder = _socket_dir.get()
    if not folder:
        return {}
    if not (folder / "guest-adb.sock").is_socket():
        raise RuntimeError("Virtual device disconnected")
    return dict(cwd=folder, env=dict(os.environ, HOME=str(folder),
                                    ADB_SERVER_SOCKET="localfilesystem:./guest-adb.sock",
                                    ADB_MDNS_AUTO_CONNECT="0", ADB_LOCAL_TRANSPORT_MAX_PORT="5554"))


def _tool(name):
    if name == "adb" and _socket_dir.get():
        # The Blood runner also resolves adb via PATH.
        executable = shutil.which(name)
        if not executable:
            raise RuntimeError("ADB unavailable")
        return executable
    if name == "adb":
        import tool_setup
        path = tool_setup.adb_path()
        if not path:
            raise RuntimeError(tool_setup.adb_problem())
        return path
    folder = "emulator"
    for variable in ("ANDROID_HOME", "ANDROID_SDK_ROOT"):
        root = os.environ.get(variable)
        if root:
            executable = shutil.which(str(Path(root) / folder / name))
            if executable:
                return executable
    executable = shutil.which(name)
    if executable:
        return executable
    raise RuntimeError(f"{name} not found. Set ANDROID_HOME or add {folder} to PATH.")


def _call(executable, *args, timeout=5, merge=False):
    label = Path(executable).name
    try:
        result = subprocess.run(
            [executable, *args], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT if merge else subprocess.PIPE,
            timeout=timeout, encoding="utf-8", errors="replace", **_transport(),
        )
    except subprocess.TimeoutExpired as exc:
        # Some adb versions stream JDWP changes indefinitely after the first list.
        if args[-1:] == ("jdwp",) and exc.stdout:
            return exc.stdout.decode(errors="replace").strip()
        raise RuntimeError(f"{label} timed out after {timeout}s.") from None
    except OSError as exc:
        raise RuntimeError(str(exc)) from exc
    if result.returncode:
        detail = "\n".join(filter(None, (result.stdout.strip(), (result.stderr or "").strip())))
        raise RuntimeError(detail or f"{label} exited with status {result.returncode}.")
    return result.stdout.strip()


def devices() -> list:
    """Return all transports, including offline and unauthorized devices."""
    lines = _call(_tool("adb"), "devices", "-l").splitlines()
    if not lines or lines[0].strip() != "List of devices attached":
        raise RuntimeError("Unexpected adb devices response: " + "\n".join(lines))
    found = []
    for line in lines[1:]:
        fields = line.split()
        if len(fields) < 2:
            continue
        serial, state, *details = fields
        if state == "no" and details[:1] == ["permissions"]:
            state = "no permissions"
        model = next((s[6:] for s in details if s.startswith("model:")), "")
        found.append({"serial": serial, "state": state, "model": model})
    return found


def _component(package, activity):
    if not isinstance(activity, str):
        raise RuntimeError("Invalid or missing launcher activity.")
    activity = activity.removeprefix(package + "/")
    if not re.fullmatch(r"\.?[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*", activity, re.ASCII):
        raise RuntimeError("Invalid or missing launcher activity.")
    if "." not in activity:
        activity = "." + activity
    return f"{package}/{activity}"


def _selected_adb(serial):
    if not serial or not re.fullmatch(r"[A-Za-z0-9_.:\[\]%-]+", serial):
        raise RuntimeError("Select a device by serial first.")
    matches = [d for d in devices() if d["serial"] == serial]
    if len(matches) != 1:
        raise RuntimeError(f"Device {serial} is missing or ambiguous.")
    if matches[0]["state"] != "device":
        raise RuntimeError(f'Device {serial} is {matches[0]["state"]}.')
    return _tool("adb"), "-s", serial


def screen(serial, request):
    """One requested screenshot or a constrained Android input event."""
    adb = _selected_adb(serial)
    action = request["action"]
    if action == "capture":
        data = subprocess.run([*adb, "exec-out", "screencap", "-p"], capture_output=True,
                              timeout=30, check=True, **_transport()).stdout
        if not data.startswith(b"\x89PNG\r\n\x1a\n") or len(data) > 16 * 1024 * 1024:
            raise ValueError("Android did not return a supported screenshot")
        return dict(image=base64.b64encode(data).decode("ascii"))
    if action == "tap":
        coords = [request["x"], request["y"]]
        if any(type(n) is not int or not 0 <= n <= 32767 for n in coords):
            raise ValueError("Invalid tap position")
        args = ("tap", *map(str, coords))
    elif action in ("home", "back", "wakeup"):
        args = ("keyevent", "KEYCODE_" + action.upper())
    else:
        raise ValueError("Invalid screen action")
    _call(*adb, "shell", "input", *args, timeout=30)
    return {}


def _app_pid(adb, package):
    try:
        pid = _call(*adb, "shell", "pidof", package)
    except RuntimeError as exc:
        raise RuntimeError(f"Cannot find {package}. Run the app first. {exc}") from exc
    if not re.fullmatch(r"[1-9][0-9]*", pid):
        raise RuntimeError(f"Expected one running process for {package}. Found: {pid or 'none'}.")
    return pid


def _debug(adb, serial, pid):
    if pid not in _call(*adb, "jdwp", timeout=2).split():
        raise RuntimeError(f"PID {pid} is not listed by adb jdwp. Run a debuggable build.")
    target = f"jdwp:{pid}"
    forwards = _call(*adb, "forward", "--list")
    for line in forwards.splitlines():
        fields = line.split()
        if len(fields) == 3 and fields[0] == serial and fields[2] == target:
            if re.fullmatch(r"tcp:[1-9][0-9]*", fields[1]):
                port = fields[1][4:]
                return int(port), False, f"Existing JDWP forward for PID {pid}. Attach with jdb -attach localhost:{port}"
    port = _call(*adb, "forward", "--no-rebind", "tcp:0", target)
    if not re.fullmatch(r"[1-9][0-9]{0,4}", port) or int(port) > 65535:
        raise RuntimeError(f"ADB did not return a valid JDWP port: {port}")
    return int(port), True, (f"JDWP forward ready for PID {pid}. Attach with jdb -attach localhost:{port}\n"
            f"When finished, remove with adb -s {serial} forward --remove tcp:{port}")


def device_action(action: str, serial: str, apk: str = "", package: str = "",
                  activity: str = "") -> dict:
    """Act only on the explicitly selected, connected device."""
    log = []
    extra = {}
    try:
        if action not in ("run", "stop", "logcat", "debug"):
            raise RuntimeError("Unknown device action.")
        # adb shell joins arguments on the device. Restrict remote arguments
        # even though no command is passed through a shell on the host.
        if not re.fullmatch(r"[A-Za-z]\w*(?:\.[A-Za-z]\w*)+", package, re.ASCII):
            raise RuntimeError("Invalid or missing application package.")
        deploy = action == "run" or (action == "debug" and bool(apk))
        if deploy:
            component = _component(package, activity)
            path = Path(apk).absolute()
            if path.suffix.lower() != ".apk" or not path.is_file():
                raise RuntimeError("APK not found. Build the app first.")
        adb = _selected_adb(serial)
        if deploy:
            install = _call(*adb, "install", "-r", str(path), timeout=480 if _socket_dir.get() else 120, merge=True)
            if "Success" not in install.splitlines():
                raise RuntimeError(install or "ADB did not confirm installation.")
            log.append(install)
            launch = _call(*adb, "shell", "am", "start", "-W", "-n", component,
                           timeout=90 if _socket_dir.get() else 30, merge=True)
            if not re.search(r"^Status:\s*ok\s*$", launch, re.MULTILINE):
                raise RuntimeError(launch or "Android did not confirm launch.")
            log.append(launch)
        elif action == "stop":
            stop = _call(*adb, "shell", "am", "force-stop", "--user", "current",
                         package, merge=True)
            if stop:
                raise RuntimeError(stop)
            log.append(f"Stopped {package} on {serial}.")
        if action in ("debug", "logcat"):
            pid = _app_pid(adb, package)
            if action == "debug":
                port, owned, message = _debug(adb, serial, pid)
                extra.update(port=port, owned=owned)
                log.append(message)
            else:
                lines = _call(*adb, "logcat", "-d", "-t", "300", "-v", "threadtime",
                              f"--pid={pid}")
                log.append(lines or f"No recent logs for {package} (PID {pid}).")
    except (RuntimeError, OSError, TypeError, ValueError) as exc:
        return {"ok": False, "log": "\n".join([*log, str(exc)])}
    return {"ok": True, "log": "\n".join(log), **extra}


def _list_avds(emulator):
    lines = _call(emulator, "-list-avds").splitlines()
    return [name for name in lines if re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]*", name)]


def avds() -> list[str]:
    """The SDK emulator is optional for physical-device users."""
    try:
        emulator = _tool("emulator")
    except RuntimeError:
        return []
    return _list_avds(emulator)


def start_avd(name: str) -> dict:
    """Launch an installed AVD. A successful request doesn't imply boot completion."""
    try:
        emulator = _tool("emulator")
        if name not in _list_avds(emulator):
            raise RuntimeError(f"Unknown Android virtual device: {name}")
        process = subprocess.Popen(
            [emulator, "-avd", name], stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True,
        )
    except (OSError, RuntimeError) as exc:
        return {"ok": False, "log": str(exc)}

    # Drain output without retaining a boot log or leaving a zombie on exit.
    tail = bytearray()

    def monitor():
        with process.stdout:
            while chunk := process.stdout.read1(4096):
                tail.extend(chunk)
                del tail[:-4096]
        process.wait()

    thread = Thread(target=monitor, daemon=True)
    thread.start()
    thread.join(timeout=0.3)
    if not thread.is_alive():
        detail = tail.decode("utf-8", errors="replace").strip()
        return {"ok": False, "log": f"Emulator exited ({process.returncode}).\n{detail}".strip()}
    return {"ok": True, "log": f"Starting {name} (PID {process.pid}). Refresh devices after boot."}
