"""Single-user loopback host for the Bloodroid Studio desktop renderer."""
import argparse
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import stat
import subprocess
import tempfile
import threading
from urllib.parse import urlsplit

from engine import analyze, native, search

WEB = Path(__file__).resolve().parent / "web"
SKIP = {".git", ".gradle", ".idea", ".tools", ".cxx", "build", "node_modules", "dist", "__pycache__"}
EXTENSIONS = {".java", ".kt", ".kts", ".gradle", ".xml", ".txt", ".properties", ".pro",
              ".json", ".md", ".aidl", ".toml", ".cpp", ".c", ".h", ".blood", ".yaml", ".yml"}
LIMIT = 512 * 1024


def revision(data):
    return hashlib.sha256(data).hexdigest()


def read_text(file):
    if not file.is_file() or file.stat().st_size > LIMIT:
        raise ValueError("Select a text file up to 512 KiB")
    data = file.read_bytes()
    if b"\0" in data:
        raise ValueError("Binary file")
    return dict(text=data.decode(), revision=revision(data))


class Project:
    def __init__(self, root):
        self.root = Path(root).expanduser().resolve(strict=True)
        if not self.root.is_dir() or self.root == self.root.parent:
            raise ValueError("Select a project folder")
        self.key = secrets.token_hex(12)
        self.lock = threading.Lock()
        self.busy = threading.Lock()
        self.artifact = {}
        self.refresh()

    def file(self, name):
        path = Path(name)
        if (path.is_absolute() or ".." in path.parts or SKIP.intersection(path.parts)
                or path.suffix.lower() not in EXTENSIONS):
            raise ValueError("Choose a supported source file inside the project")
        full = self.root / path
        if full.resolve() != full:
            raise ValueError("Linked paths are not supported")
        return full

    def refresh(self):
        files = []
        for folder, dirs, names in os.walk(self.root):
            dirs[:] = sorted(d for d in dirs if d not in SKIP and not d.startswith("."))
            for name in sorted(names):
                item = Path(folder) / name
                if item.suffix.lower() in EXTENSIONS and not item.is_symlink() and item.is_file():
                    files.append(item.relative_to(self.root).as_posix())
                    if len(files) > 10000:
                        raise ValueError("Too many files. Open a smaller project folder.")
        self.files = files
        return self.info()

    def info(self):
        return dict(root=str(self.root), name=self.root.name, key=self.key, files=self.files)

    def save(self, name, text, expected):
        data = text.encode()
        if len(data) > LIMIT or b"\0" in data:
            raise ValueError("Save a UTF-8 source file up to 512 KiB")
        with self.lock:
            file = self.file(name)
            if expected is None:
                file.parent.mkdir(parents=True, exist_ok=True)
                with file.open("xb") as stream:
                    stream.write(data)
                self.refresh()
            else:
                if read_text(file)["revision"] != expected:
                    raise ValueError(f"{name} changed on disk. Copy edits before reloading.")
                temp = tempfile.NamedTemporaryFile(dir=file.parent, delete=False)
                try:
                    with temp:
                        temp.write(data)
                    os.chmod(temp.name, stat.S_IMODE(file.stat().st_mode))
                    os.replace(temp.name, file)
                finally:
                    Path(temp.name).unlink(missing_ok=True)
            return dict(revision=revision(data))

    def find(self, query, edits):
        docs, size, skipped = [], 0, 0
        for path in self.files:
            try:
                text = edits[path] if path in edits else read_text(self.file(path))["text"]
                size += len(text.encode())
                if size > 8 * 1024 * 1024:
                    skipped += 1
                    continue
                docs.append((path, text))
            except (ValueError, OSError):
                skipped += 1
        return dict(hits=search(query, docs), skipped=skipped)

    def execute(self, request):
        from android_build import build_project
        from devices import device_action, start_avd
        action = request["action"]
        command = {"build": "B", "run": "R", "debug": "D", "logcat": "L",
                   "stop": "T", "emulator": "E"}[action]
        if not self.busy.acquire(blocking=False):
            raise ValueError("Another task is running")
        try:
            logs = []
            for stage in native(("W" + command).encode()):
                if stage == "build":
                    if request.get("trust") is not True:
                        raise ValueError("Confirm that you trust this project's build scripts")
                    result = build_project(self.root)
                    self.artifact = {k: result[k] for k in ("apk", "package", "activity")} if result["ok"] else {}
                elif stage == "emulator":
                    result = start_avd(request["avd"])
                else:
                    if not self.artifact:
                        raise ValueError("Build or run the app first")
                    result = device_action(stage, request["serial"], **self.artifact)
                logs.append(result["log"])
                if not result["ok"]:
                    break
            return dict(ok=result["ok"], log="\n".join(logs), **self.artifact)
        finally:
            self.busy.release()


def inventory():
    import devices
    result = dict(devices=[], avds=[], errors=[])
    for key in ("devices", "avds"):
        try:
            result[key] = getattr(devices, key)()
        except (OSError, RuntimeError) as error:
            result["errors"].append(str(error))
    return result


class Studio(ThreadingHTTPServer):
    def __init__(self, project, port):
        self.project = Project(project)
        self.token = secrets.token_urlsafe(32)
        self.switch = threading.Lock()
        super().__init__(("127.0.0.1", port), Handler)
        self.origin = "http://127.0.0.1:" + str(self.server_port)

    def route(self, op, req):
        if op == "info":
            return self.project.info()
        if op == "devices":
            return inventory()
        project = self.project
        if req.get("key") != project.key:
            raise ValueError("Project changed. Reload to continue.")
        if op in ("open", "create"):
            with self.switch:
                if project.busy.locked():
                    raise ValueError("Wait for the current task to finish")
                root = Path(req["root"]).expanduser()
                if not root.is_absolute():
                    raise ValueError("Use an absolute folder path")
                if op == "create":
                    from android_build import create_project
                    create_project(root, req["name"], req["package"])
                self.project = Project(root)
                return self.project.info()
        if op == "refresh":
            return project.refresh()
        if op == "read":
            return read_text(project.file(req["path"]))
        if op == "save":
            return project.save(req["path"], req["text"], req.get("revision"))
        if op == "analyze":
            if len(req["text"].encode()) > LIMIT:
                raise ValueError("Document exceeds 512 KiB")
            return analyze(req["path"], req["text"])
        if op == "index":
            from android_index import analyze_project
            return analyze_project(project.root)
        if op == "search":
            return project.find(req["query"], req["edits"])
        if op == "execute":
            return project.execute(req)
        raise ValueError("Unknown operation")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Never log the session URL or project contents.

    def send(self, code, body, mime="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def allowed(self):
        return ("http://" + self.headers.get("Host", "") == self.server.origin
                and self.headers.get("Origin", self.server.origin) == self.server.origin)

    def do_GET(self):
        name = urlsplit(self.path).path[1:] or "index.html"
        mime = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml"}
        file = WEB / name
        if not self.allowed() or file.parent != WEB or file.suffix not in mime or not file.is_file():
            return self.send(404, b"{}")
        self.send(200, file.read_bytes(), mime[file.suffix])

    def do_POST(self):
        if not self.allowed() or not secrets.compare_digest(self.headers.get("X-Session", ""), self.server.token):
            return self.send(403, b'{"error":"Unauthorized"}')
        try:
            size = int(self.headers["Content-Length"])
            if not 0 < size <= 12 * 1024 * 1024:
                raise ValueError("Invalid request size")
            req = json.loads(self.rfile.read(size))
            result = self.server.route(self.path.removeprefix("/api/"), req)
            body = json.dumps(result).encode()
        except (OSError, ValueError, RuntimeError, TypeError, KeyError, subprocess.SubprocessError) as exc:
            return self.send(400, json.dumps(dict(error=str(exc))).encode())
        self.send(200, body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=0)
    parser.add_argument("--project", type=Path, required=True)
    args = parser.parse_args()
    with Studio(args.project, args.port) as studio:
        print(f"BLOODROID_URL={studio.origin}/?token={studio.token}", flush=True)
        studio.serve_forever()
