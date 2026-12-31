"""Start the DEL editor:  py start.py

This opens the drawing page (the files in the "web" folder) in your browser and
keeps running to answer it. The page sends the two drawn models here, the
calculator in the "engine" folder computes the update, and the page draws the
answer. Only this computer can reach it. Stop it with Ctrl+C.
"""

import json
import sys
import traceback
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from engine import (check_letters, conditions, letters_in, parse, parse_postcondition,
                    parse_reading, product_update, true_worlds)

WEB = Path(__file__).resolve().parent / "web"

# address in the browser -> (file, type)
FILES = {
    "/": ("index.html", "text/html"),
    "/style.css": ("style.css", "text/css"),
    "/app.js": ("app.js", "text/javascript"),
    "/graph.js": ("graph.js", "text/javascript"),
    "/align.js": ("align.js", "text/javascript"),
    "/generate.js": ("generate.js", "text/javascript"),
    "/network.js": ("network.js", "text/javascript"),
    "/bundles.js": ("bundles.js", "text/javascript"),
    "/export.js": ("export.js", "text/javascript"),
}

# What is different in each tool. start_plausibility.py has its own TOOL.
# The page remembers your drawing per address, so the port stays the same
# whenever possible. The others are only used if another program has the first.
TOOL = {
    "name": "del-gui",                  # how a copy that already runs answers
    "title": "The DEL editor",
    "settings": "tool-epistemic.js",    # sent to the page as /tool.js
    "ports": range(8765, 8775),
}


# --- The questions the page can ask -----------------------------------------
# Each function gets the data the page sent and returns the data to send back.

def update(data):
    return {"model": product_update(data["epistemic"], data["event"])}


def check(data):
    """Can everything that was typed at an event be read?"""
    agents = data.get("agents", [])
    changes = parse_postcondition(data.get("post", ""))
    formulas = [parse(data["formula"]), *changes.values()]
    parse_reading(data.get("reading", ""), agents)
    check_letters([*changes, *(letter for f in formulas for letter in letters_in(f))],
                  agents, data.get("network", False))
    return {}


def network_conditions(data):
    """The pre- and postcondition that belong to a reading action in a network."""
    reads = parse_reading(data["reading"], data["agents"])
    pre, post = conditions(reads, data["rule"], data["mutual"])
    return {"pre": pre, "post": post}


def model_check(data):
    return {"worlds": true_worlds(data["sentence"], data["model"])}


TOOL["questions"] = {"/update": update, "/check": check, "/model-check": model_check,
                     "/conditions": network_conditions}


class Handler(BaseHTTPRequestHandler):
    tool = TOOL

    def do_GET(self):
        if self.path == "/ping":
            self.send(200, "text/plain", self.tool["name"].encode())
        elif self.path == "/tool.js":
            self.send(200, "text/javascript", (WEB / self.tool["settings"]).read_bytes())
        elif self.path in FILES:
            name, kind = FILES[self.path]
            self.send(200, kind, (WEB / name).read_bytes())
        else:
            self.send(404, "text/plain", b"Not found")

    def do_POST(self):
        questions = self.tool["questions"]
        if self.path not in questions:
            self.send(404, "text/plain", b"Not found")
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            data = json.loads(self.rfile.read(length))
            status, answer = 200, questions[self.path](data)
        except ValueError as error:
            # ModelError, FormulaError and UpdateUndefined are all ValueErrors
            # with a message written for the user.
            status, answer = 400, {"error": str(error)}
        except Exception:
            traceback.print_exc()
            status, answer = 500, {"error": "Something went wrong in the Python "
                                            "program. Its window shows the details."}
        self.send(status, "application/json", json.dumps(answer).encode("utf-8"))

    def send(self, status, kind, body):
        self.send_response(status)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")   # always show the newest files
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass                    # do not print a line for every request


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows, True would let two programs share one port without an error.
    allow_reuse_address = sys.platform != "win32"


def already_running(port, name):
    """Is the program that uses this port another copy of this editor?"""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/ping", timeout=1) as reply:
            return reply.read() == name.encode()
    except (OSError, ValueError):
        return False


def main(tool=TOOL):
    ports = tool["ports"]
    handler = type("ToolHandler", (Handler,), {"tool": tool})
    for port in ports:
        address = f"http://127.0.0.1:{port}/"
        try:
            server = Server(("127.0.0.1", port), handler)
        except OSError:                         # the port is taken
            if already_running(port, tool["name"]):
                print(f"{tool['title']} is already running. Opening {address}")
                webbrowser.open(address)
                return
            continue
        print(f"{tool['title']} is running at {address}")
        print("Leave this window open while you draw. Press Ctrl+C here to stop.")
        webbrowser.open(address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("Stopped.")
        return
    print(f"Could not start: ports {ports[0]} to {ports[-1]} are all in use.")


if __name__ == "__main__":
    main()
