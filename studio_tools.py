"""UI bridge for managed tool jobs. The native tools own the virtual device."""
import os
from pathlib import Path
import secrets
import shutil
import signal
import subprocess
import sys
import threading

APP = Path(__file__).resolve().parent
BIN = APP / "build"


def managed():
    data = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share")
    if not data.is_absolute():
        data = Path.home() / ".local/share"
    return data / "bloodroid-studio"


class Job:
    """Capture progress without blocking the UI, retaining only the last 32 KiB."""
    def __init__(self):
        self.lock = threading.RLock()
        self.process = None
        self.component = ""
        self.cancelled = False
        self.log = b""
        self.ok = None

    def snapshot(self):
        with self.lock:
            return dict(component=self.component, active=self.process is not None,
                        ok=self.ok, log=self.log.decode(errors="replace"))

    def start(self, component, args, cwd):
        with self.lock:
            if self.process:
                raise ValueError("Another operation is running")
            self.process = subprocess.Popen(args, cwd=cwd, start_new_session=True,
                                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                            stderr=subprocess.STDOUT)
            self.component = component
            self.cancelled = False
            self.log = b""
            self.ok = None
            threading.Thread(target=self._watch, args=(self.process,), daemon=True).start()
            return self.snapshot()

    def _watch(self, proc):
        with proc.stdout:
            while chunk := proc.stdout.read1(4096):
                with self.lock:
                    self.log = (self.log + chunk)[-32768:]
        code = proc.wait()
        with self.lock:
            self.ok = not self.cancelled and code == 0
            if self.cancelled:
                self.log += b"\nCancelled."
            elif code and not self.log:
                self.log = f"Process exited with status {code}.".encode()
            self.process = None

    def cancel(self):
        with self.lock:
            proc = self.process
            if not proc or proc.poll() is not None:
                return
            self.cancelled = True
            try:
                os.killpg(proc.pid, signal.SIGTERM)
            except ProcessLookupError:
                return
        try:
            proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


class Tools:
    def __init__(self):
        self.download = Job()
        self.runner = Job()
        self.lock = threading.Lock()
        self.review = None

    def terms(self, req):
        if req.get("network") is not True:
            raise ValueError("Confirm the request to download the SDK terms")
        import tool_setup
        component = req.get("component", "gradle")
        if component not in ("adb", "gradle"):
            raise ValueError("Unknown license request")
        text = tool_setup.platform_terms() if component == "adb" else tool_setup.license_text()
        if not text.strip():
            raise ValueError("No terms received. Please retry.")
        token = secrets.token_urlsafe()
        with self.lock:
            self.review = (component, token)
        return dict(text=text, review=token)

    def install(self, req):
        component = req["component"]
        if component == "guest" and sys.platform == "darwin":
            raise ValueError("The Android-x86 guest requires Linux")
        if component not in ("adb", "kotlin", "gradle", "guest") or req.get("network") is not True:
            raise ValueError("Confirm the optional download")
        with self.lock:
            if component in ("adb", "gradle"):
                if (self.review != (component, req.get("review"))
                        or req.get("acceptDownload") is not True
                        or (component == "gradle" and req.get("acceptSDK") is not True)):
                    raise ValueError("Review and accept the Android SDK terms")
                self.review = None
            root = managed()
            root.mkdir(parents=True, exist_ok=True, mode=0o700)
            if root.is_symlink() or root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o022:
                raise ValueError("The managed tools directory must be private to this user")
            if component == "guest":
                if self.runner.snapshot()["active"]:
                    raise ValueError("Stop the virtual device before setup")
                args = [BIN / "provision", "--install"]
            else:
                args = [sys.executable, "-u", Path(__file__).resolve(), component]
                if component in ("adb", "gradle"):
                    args.append("--agreements-accepted")
            return self.download.start(component, args, root)

    def status(self):
        import tool_setup
        state = tool_setup.status()
        root = managed()
        state.update(guest=False, guestDetails="Virtual device not installed.",
                     runnerAvailable=bool(shutil.which("qemu-system-x86_64") and
                                          (BIN / "runner").is_file()))
        if root.is_dir() and not root.is_symlink() and (BIN / "provision").is_file():
            result = subprocess.run([BIN / "provision", "--check"], cwd=root, timeout=10,
                                    capture_output=True, text=True)
            state.update(guest=result.returncode == 0, guestDetails=(result.stdout+result.stderr).strip())
        return state

    def device_state(self):
        state = self.runner.snapshot()
        root = managed() / "guest"
        status = "stopped"
        if root.is_dir() and (BIN / "runner").is_file():
            result = subprocess.run([BIN / "runner", "--status"], cwd=root, timeout=5,
                                    capture_output=True, text=True)
            if result.returncode == 0:
                status = result.stdout.strip()
        if state["active"] and status == "stopped":
            status = "starting"
        return dict(state=status, **state)

    def device(self, action):
        root = managed() / "guest"
        if action == "start":
            with self.lock:
                if self.download.snapshot()["active"]:
                    raise ValueError("Wait for setup to finish")
                state = self.status()
                if not state["guest"] or not state["runnerAvailable"]:
                    raise ValueError("Set up the virtual device first")
                self.runner.start("device", [BIN / "runner", "--start"], root)
        elif action == "stop":
            if root.is_dir():
                subprocess.run([BIN / "runner", "--stop"], cwd=root, timeout=10, check=True,
                               stdout=subprocess.DEVNULL)
        elif action != "status":
            raise ValueError("Invalid device command")
        return self.device_state()

    def close(self):
        self.download.cancel()
        self.runner.cancel()


if __name__ == "__main__":
    import tool_setup
    try:
        component = sys.argv[1]
        if component not in ("adb", "gradle", "kotlin"):
            raise ValueError("Unknown component")
        accepted = sys.argv[2:] == ["--agreements-accepted"]
        if component in ("adb", "gradle") and not accepted:
            raise ValueError("Review the SDK terms in Studio first")
        outcome = tool_setup.install(component, accept_license=accepted)
        print(outcome["log"])
        sys.exit(0 if outcome["ok"] else 1)
    except Exception as error:
        print(str(error))
        sys.exit(1)
