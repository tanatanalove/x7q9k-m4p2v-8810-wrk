import hmac
import http.client
import json
import os
import re
import secrets
import subprocess
import tempfile
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NODE_ID = os.environ.get("BEBAS_NODE_ID", "local-pc-1")
NODE_LABEL = os.environ.get("BEBAS_NODE_LABEL", "PC Lokal Ringan (Abliterated)")
BEBAS_GATEWAY = os.environ.get("BEBAS_GATEWAY", "https://ai.falahw.my.id").rstrip("/")
BEBAS_API_KEY = os.environ.get("BEBAS_API_KEY", "").strip()
API_SECRET = "local-" + secrets.token_hex(16)
PROXY_PORT = int(os.environ.get("PROXY_PORT", "11435"))


def get_installed_models():
    try:
        with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=3) as r:
            data = json.loads(r.read().decode())
            return [m["name"] for m in data.get("models", []) if m.get("name")]
    except Exception:
        return []


def send_heartbeat(tunnel_url: str):
    if not BEBAS_API_KEY.startswith("sk-bebas-"):
        print("[Heartbeat skip] BEBAS_API_KEY tidak ditemukan.", flush=True)
        return
    payload = json.dumps({
        "nodeId": NODE_ID,
        "label": NODE_LABEL,
        "baseUrl": tunnel_url + "/v1",
        "apiKey": API_SECRET,
        "models": get_installed_models(),
    }).encode()
    req = urllib.request.Request(
        BEBAS_GATEWAY + "/api/nodes/heartbeat",
        data=payload,
        headers={
            "Authorization": "Bearer " + BEBAS_API_KEY,
            "Content-Type": "application/json",
            "User-Agent": "BebasAI-LocalNode/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            print(f"[Heartbeat {r.status}] Auto-sync aktif ke {BEBAS_GATEWAY} ({NODE_ID})", flush=True)
    except Exception as e:
        print("[Heartbeat warn]", e, flush=True)


def heartbeat_loop(tunnel_url: str, stop_evt: threading.Event):
    while not stop_evt.is_set():
        send_heartbeat(tunnel_url)
        stop_evt.wait(60)


class AuthOllamaProxy(BaseHTTPRequestHandler):
    def _check_auth(self):
        auth = self.headers.get("Authorization", "")
        return hmac.compare_digest(auth.encode(), ("Bearer " + API_SECRET).encode())

    def _forward(self):
        if not self._check_auth():
            self.send_response(401)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"error":"Unauthorized"}')
            return
        length = int(self.headers.get("Content-Length", "0") or 0)
        body = self.rfile.read(length) if length > 0 else None
        conn = http.client.HTTPConnection("127.0.0.1", 11434, timeout=300)
        headers = {}
        if self.headers.get("Content-Type"):
            headers["Content-Type"] = self.headers["Content-Type"]
        conn.request(self.command, self.path, body=body, headers=headers)
        resp = conn.getresponse()
        self.send_response(resp.status)
        for k, v in resp.getheaders():
            if k.lower() not in ("transfer-encoding", "connection", "content-length"):
                self.send_header(k, v)
        self.end_headers()
        try:
            while True:
                chunk = resp.read1(4096)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass
        finally:
            conn.close()

    def do_GET(self):
        self._forward()

    def do_POST(self):
        self._forward()

    def log_message(self, *args):
        pass


def main():
    stop_evt = threading.Event()
    srv = ThreadingHTTPServer(("127.0.0.1", PROXY_PORT), AuthOllamaProxy)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print(f"Authenticated Proxy aktif di 127.0.0.1:{PROXY_PORT}", flush=True)

    empty_cfg = os.path.join(tempfile.gettempdir(), "bebas-empty-cf-config.yml")
    with open(empty_cfg, "w", encoding="utf-8") as f:
        f.write("")

    cf = subprocess.Popen(
        ["cloudflared", "tunnel", "--config", empty_cfg, "--no-autoupdate", "--url", f"http://127.0.0.1:{PROXY_PORT}"],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    url_found = None
    try:
        assert cf.stdout is not None
        for line in cf.stdout:
            m = re.search(r"(https://[a-zA-Z0-9-]+\.trycloudflare\.com)", line)
            if m and not url_found:
                url_found = m.group(1)
                print("TUNNEL_READY:", url_found + "/v1", flush=True)
                print("MODELS:", get_installed_models(), flush=True)
                threading.Thread(target=heartbeat_loop, args=(url_found, stop_evt), daemon=True).start()
    finally:
        stop_evt.set()
        srv.shutdown()
        cf.terminate()


if __name__ == "__main__":
    main()
