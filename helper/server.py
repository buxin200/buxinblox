import json, shutil, subprocess, tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
SITE = HERE.parent
BOARDS = {
    "uno": "arduino:avr:uno",
    "nano": "arduino:avr:nano",
    "nanoold": "arduino:avr:nano:cpu=atmega328old",
    "esp32": "esp32:esp32:esp32",
}
LOCAL = ("localhost:8000", "127.0.0.1:8000")
# Fixed types, because Windows can report .js as text/plain and break modules.
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".bin": "application/octet-stream",
}


def find_cli():
    found = shutil.which("arduino-cli")
    if found:
        return found
    for folder in (HERE, SITE.parent):
        for name in ("arduino-cli.exe", "arduino-cli"):
            if (folder / name).is_file():
                return str(folder / name)
    return str(HERE / "arduino-cli")


CLI = find_cli()


def cli(*args):
    return subprocess.run([CLI, *args], capture_output=True, text=True, timeout=600)


def list_ports():
    r = cli("board", "list", "--format", "json")
    if r.returncode:
        raise RuntimeError(r.stderr)
    data = json.loads(r.stdout or "[]")
    if isinstance(data, dict):
        data = data.get("detected_ports", [])
    out = []
    for item in data:
        address = item["port"]["address"]
        names = [b["name"] for b in item.get("matching_boards", [])]
        out.append({"address": address, "label": f"{address} {names[0] if names else ''}".strip()})
    return out


def site_file(path):
    rel = unquote(urlsplit(path).path).lstrip("/") or "index.html"
    target = (SITE / rel).resolve()
    if SITE not in target.parents or HERE in target.parents:
        return None
    if target.suffix.lower() not in TYPES or not target.is_file():
        return None
    return target


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # Reuse connections, which loads many small files faster.
    timeout = 60

    def send(self, body, kind="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_file(self, target):
        # The browser asks each time, and gets a short "unchanged" answer when it already has the file.
        info = target.stat()
        tag = f'"{info.st_mtime_ns:x}-{info.st_size:x}"'
        same = self.headers.get("If-None-Match") == tag
        data = b"" if same else target.read_bytes()
        self.send_response(304 if same else 200)
        self.send_header("ETag", tag)
        self.send_header("Cache-Control", "no-cache")
        if not same:
            self.send_header("Content-Type", TYPES[target.suffix.lower()])
            self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") not in LOCAL:
            return self.send_error(403)
        if self.path == "/ports":
            try:
                return self.send({"ports": list_ports()})
            except Exception as e:
                return self.send({"error": f"arduino-cli problem: {e}"})
        target = site_file(self.path)
        if target:
            return self.send_file(target)
        self.send_error(404)

    def do_POST(self):
        # Only accept requests from this page, not from other websites
        origin = self.headers.get("Origin")
        if (self.path != "/upload" or self.headers.get("Host") not in LOCAL
                or origin not in [f"http://{h}" for h in LOCAL]):
            return self.send_error(403)
        try:
            data = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            with tempfile.TemporaryDirectory() as tmp:
                sketch = Path(tmp) / "traffic"
                sketch.mkdir()
                (sketch / "traffic.ino").write_text(data["code"])
                r = cli("compile", "--upload", "-b", BOARDS[data["board"]],
                        "-p", data["port"], str(sketch))
            self.send({"ok": r.returncode == 0, "log": (r.stdout + r.stderr)[-2000:]})
        except Exception as e:
            self.send({"ok": False, "log": str(e)})


print("Open http://localhost:8000  (Ctrl+C to stop)")
ThreadingHTTPServer.request_queue_size = 64
ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
