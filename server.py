"""Server cục bộ cho app từ vựng. Chỉ nghe 127.0.0.1. Chạy: python server.py"""
import argparse, json, os, shutil, sys, threading, urllib.request, webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MAX_BODY = 5 * 1024 * 1024
LOCK = threading.Lock()


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript; charset=utf-8",
                      ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                      ".json": "application/json; charset=utf-8"}

    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT / "static"), **k)

    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def reply(self, code, obj):
        b = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def host_ok(self):
        """Chặn trang web lạ gọi vào server (DNS rebinding, CSRF)."""
        hosts = {f"{h}:{self.server.server_port}" for h in ("127.0.0.1", "localhost")}
        origin = self.headers.get("Origin")
        if self.headers.get("Host") in hosts and (origin is None or origin in {"http://" + h for h in hosts}):
            return True
        self.reply(403, {"error": "forbidden"})
        return False

    def load(self):
        """Đọc progress.json; hỏng hoặc mất trong khi còn bản sao thì báo lỗi, không coi là chưa học gì."""
        f = self.server.file
        if not f.exists():
            if f.with_suffix(".bak.json").exists():
                raise ValueError("mất progress.json nhưng còn progress.bak.json")
            return {}
        state = json.loads(f.read_text(encoding="utf-8"))
        if not isinstance(state, dict):
            raise ValueError("sai định dạng")
        return state

    def do_GET(self):
        if not self.host_ok():
            return
        if self.path != "/api/state":
            return super().do_GET()
        try:
            with LOCK:
                state = self.load()
        except (ValueError, OSError) as e:
            return self.reply(500, {"error": f"Không đọc được progress.json: {e}"})
        self.reply(200, state)

    def do_PUT(self):
        if not self.host_ok():
            return
        if self.path != "/api/state":
            return self.reply(404, {"error": "not found"})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "cần application/json"})
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            size = -1
        if not 0 <= size <= MAX_BODY:
            self.close_connection = True
            return self.reply(413, {"error": "dữ liệu quá lớn"})
        try:
            state = json.loads(self.rfile.read(size))
            assert isinstance(state, dict)
        except (ValueError, AssertionError):
            return self.reply(400, {"error": "JSON không hợp lệ"})
        f = self.server.file
        with LOCK:
            try:
                rev = self.load().get("rev", 0)
            except (ValueError, OSError) as e:
                return self.reply(500, {"error": f"Không ghi đè vì progress.json có vấn đề: {e}"})
            if state.get("rev", 0) != rev:
                return self.reply(409, {"error": "tab khác đã lưu bản mới hơn, hãy tải lại trang"})
            state["rev"] = rev + 1
            tmp = f.with_suffix(".tmp")
            tmp.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
            if f.exists():
                shutil.copy2(f, f.with_suffix(".bak.json"))
            os.replace(tmp, f)
        self.reply(200, {"rev": rev + 1})


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # trên Windows, reuse cho phép hai server cùng cổng
    daemon_threads = True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--data-dir", default=str(ROOT))
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    url = f"http://127.0.0.1:{a.port}/"
    try:
        srv = Server(("127.0.0.1", a.port), Handler)
    except OSError:
        try:
            with urllib.request.urlopen(url, timeout=3) as r:
                mine = "Từ vựng của tôi" in r.read().decode("utf-8", "replace")
        except OSError:
            mine = False
        if not mine:
            sys.exit(f"Cổng {a.port} đang bị chương trình khác dùng. Thử: python server.py --port 8770")
        if not a.no_browser:
            webbrowser.open(url)
        return
    srv.file = Path(a.data_dir) / "progress.json"
    print(f"Từ vựng của tôi: http://127.0.0.1:{srv.server_port}/  (đóng cửa sổ này để tắt)", flush=True)
    if not a.no_browser:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
