#!/usr/bin/env python3
"""Health check for the local JSReverser-MCP setup: the debug browser at BROWSER_URL and the vendored server boot (log at LOG_FILE), reported as JSON status."""

import json
import os
import signal
import subprocess
import sys
import time
import urllib.request

USAGE = 'Usage: check_local_js_reverse_mcp.py   (takes no options; BROWSER_URL and LOG_FILE come from the environment) — checks the debug browser and the local MCP server boot, as JSON'
# `--help` anywhere on the line: the usage on stdout, exit 0, and nothing else runs — as every
# script of this collection answers (scripts/lib/usage.js for the JavaScript ones)
if '--help' in sys.argv[1:] or '-h' in sys.argv[1:]:
    print(USAGE)
    sys.exit(0)

def check_browser(url: str) -> dict:
    with urllib.request.urlopen(f"{url}/json/version", timeout=1.5) as resp:
        return json.load(resp)


def main() -> int:
    browser_url = os.environ.get("BROWSER_URL", "http://127.0.0.1:9222")
    log_file = os.environ.get("LOG_FILE", "/tmp/js-reverse-mcp-local.log")
    project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    server = os.path.join(project_root, "vendor", "JSReverser-MCP", "build", "src", "index.js")

    try:
        browser = check_browser(browser_url)
    except Exception as exc:
        print(json.dumps({
            "healthy": False,
            "stage": "browser",
            "browser_url": browser_url,
            "error": str(exc),
        }, ensure_ascii=True, indent=2))
        return 1

    with open(log_file, "ab") as logfh:
        proc = subprocess.Popen(
            ["node", server, "--browserUrl", browser_url, "--logFile", log_file],
            cwd=project_root,
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=logfh,
        )
        try:
            time.sleep(1.5)
            alive = proc.poll() is None
            status = {
                "healthy": alive,
                "stage": "mcp",
                "browser_url": browser_url,
                "browser": browser.get("Browser"),
                "websocket": browser.get("webSocketDebuggerUrl"),
                "pid": proc.pid,
                "log_file": log_file,
            }
            if not alive:
                status["exit_code"] = proc.returncode
            print(json.dumps(status, ensure_ascii=True, indent=2))
            return 0 if alive else 1
        finally:
            if proc.poll() is None:
                proc.send_signal(signal.SIGTERM)
                try:
                    proc.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=2)


if __name__ == "__main__":
    sys.exit(main())
