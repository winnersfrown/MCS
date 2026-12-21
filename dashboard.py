"""Local dashboard for the MCS simulation. Run with python dashboard.py."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from simulation import Config, run, summarize

ROOT = Path(__file__).resolve().parent
FIELDS = {"discrepancy_rate", "review_cost", "score_shape", "trials"}


def calculate(values):
    if not isinstance(values, dict) or set(values) != FIELDS:
        raise ValueError("Supply all four dashboard inputs.")
    if any(type(v) not in (int, float) for v in values.values()):
        raise ValueError("Inputs must be numbers.")
    if values["review_cost"] > 10000 or values["trials"] > 5000:
        raise ValueError("Use at most $10,000 per review and 5,000 trials.")
    config = Config(**values)
    return summarize(config, *run(config))


class Handler(BaseHTTPRequestHandler):
    def respond(self, status, body, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if urlsplit(self.path).path != "/":
            return self.send_error(404)
        page = (ROOT / "dashboard.html").read_text(encoding="utf-8")
        sample = (ROOT / "examples/summary.json").read_text(encoding="utf-8")
        self.respond(200, page.replace("__SAMPLE__", sample).encode(), "text/html")

    def do_POST(self):
        if self.path != "/run" or self.headers.get_content_type() != "application/json":
            return self.send_error(400)
        if self.headers.get("Host") not in {"127.0.0.1:8765", "localhost:8765"}:
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 1024:
                raise ValueError("Invalid request size.")
            result = calculate(json.loads(self.rfile.read(size)))
            self.respond(200, json.dumps(result, allow_nan=False).encode())
        except (ValueError, OverflowError, RecursionError) as error:
            self.respond(400, json.dumps({"error": str(error)}).encode())


if __name__ == "__main__":
    with HTTPServer(("127.0.0.1", 8765), Handler) as server:
        print("Open http://127.0.0.1:8765 in your browser. Press Ctrl+C to stop.")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
