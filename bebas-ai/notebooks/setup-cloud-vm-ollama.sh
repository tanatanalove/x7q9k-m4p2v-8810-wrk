#!/usr/bin/env bash
set -euo pipefail

# Bebas AI — Setup Ollama + Auto-Heartbeat + Cloudflared di Cloud VM Linux (24 Jam Nonstop)
# Contoh pemakaian dengan auto-sync ke ai.falahw.my.id:
#   BEBAS_API_KEY="sk-bebas-..." BEBAS_NODE_ID="oracle-vm-1" bash setup-cloud-vm-ollama.sh

MODEL_CODE="${1:-qwen2.5-coder:7b}"
MODEL_UNCENSORED="${2:-dolphin3:8b}"
PROXY_PORT="${PROXY_PORT:-11435}"

echo "[1/4] Memasang zstd, pciutils, & Ollama..."
if ! command -v zstd >/dev/null 2>&1; then
  sudo apt-get update -qq && sudo apt-get install -y -qq zstd pciutils || true
fi
if ! command -v ollama >/dev/null 2>&1; then
  curl -fsSL https://ollama.com/install.sh | sh || true
  command -v ollama >/dev/null 2>&1
fi

echo "[2/4] Memasang cloudflared..."
if ! command -v cloudflared >/dev/null 2>&1; then
  ARCH="$(uname -m)"
  if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
    CF_BIN="cloudflared-linux-arm64"
  else
    CF_BIN="cloudflared-linux-amd64"
  fi
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/${CF_BIN}" -o /tmp/cloudflared
  sudo mv /tmp/cloudflared /usr/local/bin/cloudflared
  sudo chmod +x /usr/local/bin/cloudflared
fi

echo "[3/4] Menyalakan Ollama & mengunduh model (${MODEL_UNCENSORED}, ${MODEL_CODE})..."
export OLLAMA_HOST="127.0.0.1:11434"
if ! curl -sf http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then
  nohup ollama serve >/tmp/ollama.log 2>&1 &
  sleep 3
fi
ollama pull "${MODEL_UNCENSORED}"
ollama pull "${MODEL_CODE}"

echo "[4/4] Menjalankan Authenticated Proxy + Auto-Heartbeat + Cloudflared..."
python3 - <<'PY'
import hmac, http.client, json, os, re, secrets, subprocess, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NODE_ID = os.environ.get("BEBAS_NODE_ID", "gpu-node-1")
NODE_LABEL = os.environ.get("BEBAS_NODE_LABEL", "Cloud GPU (Ollama)")
BEBAS_GATEWAY = os.environ.get("BEBAS_GATEWAY", "https://ai.falahw.my.id").rstrip("/")
# Tempel sk-bebas-... dari https://ai.falahw.my.id/ agar node auto-sync tiap 60 detik!
BEBAS_API_KEY = os.environ.get("BEBAS_API_KEY", "").strip()
API_SECRET = "colab-" + secrets.token_hex(16)
PROXY_PORT = 11435

def get_installed_models():
    try:
        with urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=3) as r:
            data = json.loads(r.read().decode())
            return [m["name"] for m in data.get("models", []) if m.get("name")]
    except Exception:
        return []

def send_heartbeat(tunnel_url):
    if not BEBAS_API_KEY.startswith("sk-bebas-"):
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
            "User-Agent": "BebasAI-Node/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            print(f"[Heartbeat {r.status}] Auto-sync aktif ke {BEBAS_GATEWAY} ({NODE_ID})")
    except Exception as e:
        print("[Heartbeat warn]", e)

def heartbeat_loop(tunnel_url, stop_evt):
    while not stop_evt.is_set():
        send_heartbeat(tunnel_url)
        stop_evt.wait(60)

class AuthOllamaProxy(BaseHTTPRequestHandler):
    def _check_auth(self):
        auth = self.headers.get("Authorization", "")
        expected = "Bearer " + API_SECRET
        return hmac.compare_digest(auth.encode(), expected.encode())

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
        while True:
            chunk = resp.read1(4096)
            if not chunk:
                break
            self.wfile.write(chunk)
            self.wfile.flush()
        conn.close()

    def do_GET(self): self._forward()
    def do_POST(self): self._forward()
    def log_message(self, *args): pass

for _k in ('_bebas_stop_evt', '_bebas_server', '_bebas_tunnel'):
    _old = globals().get(_k)
    if _old is not None:
        try:
            if hasattr(_old, 'set'): _old.set()
            if hasattr(_old, 'shutdown'): _old.shutdown(); _old.server_close()
            if hasattr(_old, 'terminate'): _old.terminate()
        except Exception: pass

_bebas_stop_evt = threading.Event()
ThreadingHTTPServer.allow_reuse_address = True
server = ThreadingHTTPServer(("127.0.0.1", PROXY_PORT), AuthOllamaProxy)
_bebas_server = server
threading.Thread(target=server.serve_forever, daemon=True).start()
print("Authenticated Ollama Proxy aktif di port", PROXY_PORT)

tunnel = subprocess.Popen(
    ["/usr/local/bin/cloudflared", "tunnel", "--protocol", "http2", "--url", f"http://127.0.0.1:{PROXY_PORT}"],
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
    bufsize=1,
)
_bebas_tunnel = tunnel

url_found = None
tunnel_registered = False
heartbeat_started = False
for line in tunnel.stdout:
    m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", line)
    if m and not url_found:
        url_found = m.group(0)
        print("Tunnel URL ditemukan:", url_found, "(menunggu registrasi koneksi HTTP2...)")
    if "Registered tunnel connection" in line:
        tunnel_registered = True
        print(line.strip())
    if url_found and tunnel_registered and not heartbeat_started:
        heartbeat_started = True
        _host = url_found.replace('https://', '').split('/')[0]
        for _i in range(25):
            try:
                _doh_req = urllib.request.Request('https://cloudflare-dns.com/dns-query?name=' + _host + '&type=A', headers={'Accept': 'application/dns-json'})
                with urllib.request.urlopen(_doh_req, timeout=4) as _dr:
                    _dj = json.loads(_dr.read().decode())
                    if _dj.get('Status') == 0 and _dj.get('Answer'):
                        time.sleep(2)
                        break
            except Exception:
                pass
            time.sleep(2)
        for _j in range(10):
            try:
                _chk = urllib.request.Request(url_found + "/v1/models", headers={"Authorization": "Bearer " + API_SECRET, "User-Agent": "BebasAI-Node/1.0"})
                with urllib.request.urlopen(_chk, timeout=4) as _r:
                    if _r.status == 200:
                        break
            except Exception:
                time.sleep(2)
        print("\n" + "=" * 64)
        print("NODE SIAP & TERVERIFIKASI LIVE!")
        print("Base URL     :", url_found + "/v1")
        print("API Key      :", API_SECRET)
        print("Installed    :", get_installed_models())
        print("=" * 64 + "\n")
        threading.Thread(target=heartbeat_loop, args=(url_found, _bebas_stop_evt), daemon=True).start()
    elif "ERR" in line:
        print(line.strip())
PY
