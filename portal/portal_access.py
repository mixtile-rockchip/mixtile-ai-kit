"""Expose the development portal on all IPv4 interfaces."""
import fcntl
from http.server import ThreadingHTTPServer
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import struct
import tempfile
import threading
from urllib.parse import urlsplit

LOOP = "127.0.0.1"


def addresses():
    """Return addresses for display only. Interface changes never affect the listener."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        for _, name in socket.if_nameindex():
            if name == "lo" or name.startswith(("docker", "veth", "br-", "virbr")):
                continue
            try:
                data = fcntl.ioctl(sock, 0x8915, struct.pack("256s", name.encode()[:15]))
            except OSError:
                continue
            yield {"nic": name, "ip": socket.inet_ntoa(data[20:24])}


class Service(ThreadingHTTPServer):
    request_queue_size = 64


class Access:
    def __init__(self, root, port, handler):
        root = Path(root)
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.network = root / "network"
        self.lock = threading.Lock()
        self.handler = handler
        self.server = None
        self.host = os.getenv("AI_CENTER_HOST", "0.0.0.0")
        # Older files also contain a LAN switch and a NIC. Only the port still applies.
        self.port = int(self.network.read_text().splitlines()[0]) if self.network.exists() else port

    def settings(self, local):
        return dict(port=self.port, bind=self.host, addresses=list(addresses()),
                    local=local, hostname=os.getenv("AI_CENTER_DEVICE_NAME") or socket.gethostname())

    def listen(self, port):
        server = Service((self.host, port), self.handler)
        server.access = self
        return server

    def serve(self):
        self.server = self.listen(self.port)
        while True:
            with self.server as active:
                active.serve_forever(poll_interval=0.2)

    def change_port(self, port):
        with self.lock:
            if port == self.port:
                return
            new = self.listen(port)
            try:
                with tempfile.TemporaryDirectory(dir=self.network.parent) as folder:
                    pending = Path(folder) / "network"
                    pending.write_text(f"{port}\n")
                    pending.replace(self.network)
            except OSError:
                new.server_close()
                raise
            old, self.server, self.port = self.server, new, port
            old.shutdown()

    def valid_host(self, host):
        # Accept IP literals and requests that already resolved to this machine.
        name, sep, port = host.lower().rpartition(":")
        if not sep:
            name = host.lower()
        elif not re.fullmatch(r"[0-9]{1,5}", port) or not 1 <= int(port) <= 65535:
            return False
        if name == "localhost":
            return True
        if name.removesuffix(".").endswith(".local"):
            machine = socket.gethostname().lower().removesuffix(".local")
            return name.removesuffix(".") == machine + ".local"
        try:
            ipaddress.IPv4Address(name)
        except ValueError:
            return False
        return True

    def gate(self, h, api):
        def reply(code, data, redirect=None):
            body = json.dumps(data).encode()
            h.send_response(code)
            h.send_header("Content-Type", "application/json")
            h.send_header("Content-Length", str(len(body)))
            h.send_header("Cache-Control", "no-store")
            if redirect:
                h.send_header("Location", redirect)
            h.end_headers()
            if h.command != "HEAD":
                h.wfile.write(body)
            return True

        def error(code, reason):
            return reply(code, {"error": reason})

        if not h.path.startswith("/") or len(h.headers.get_all("Host", [])) != 1:
            return error(400, "host")
        host = h.headers["Host"]
        if not self.valid_host(host):
            return error(403, "host")
        if h.headers.get("Origin") not in (None, "http://" + host, "https://" + host):
            return error(403, "origin")
        if h.command != "GET" and h.headers.get("Sec-Fetch-Site") == "cross-site":
            return error(403, "origin")
        url = urlsplit(h.path)
        path = url.path
        if path.startswith("/v1/"):
            return api.dispatch(h, url)
        if path in ("/login", "/login.html") and h.command in ("GET", "HEAD"):
            return reply(302, {}, redirect="/")
        if not path.startswith("/api/access/"):
            return False
        if path == "/api/access/status" and h.command == "GET":
            return reply(200, dict(setup=False, authentication=False))
        if path != "/api/access/settings":
            return error(404, "path")
        local = h.client_address[0] == LOOP
        if h.command == "GET":
            return reply(200, self.settings(local))
        if not local:
            return error(403, "local_only")
        if (h.command != "POST" or h.headers.get("X-SDK-Access") != "1"
                or h.headers.get_content_type() != "application/json"):
            return error(403, "request")
        try:
            size = int(h.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                return error(400, "request")
            data = json.loads(h.rfile.read(size))
        except ValueError:
            return error(400, "request")
        port = data.get("port") if isinstance(data, dict) else None
        if type(port) != int or not 1024 <= port <= 65535 or port in (18091, 18092):
            return error(400, "port")
        try:
            self.change_port(port)
        except OSError:
            return error(409, "bind")
        return reply(200, self.settings(local))
