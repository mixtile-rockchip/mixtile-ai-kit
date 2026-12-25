"""Bridge between the Settings card and a single host-owned systemd task."""
import json
import os
from pathlib import Path
import secrets
import threading
import time

PUBLIC=Path("/run/sdk-status")
INBOX=Path("/run/sdk-requests")
ROUTE="/api/system-update"
BUILD=int(os.environ.get("MIXTILE_BUILD","0"))
LOCK=threading.Lock()
ACTIVE={"checking","downloading","installing"}


def snapshot():
    try:
        result=json.loads((PUBLIC/"state.json").read_text())
    except FileNotFoundError:
        result={"stage":"idle"}
    result["running"]=BUILD
    result["running_version"]=os.environ.get("MIXTILE_VERSION")
    result["revision"]=os.environ.get("MIXTILE_REVISION")
    result["enabled"]=(PUBLIC/"watcher").is_file()
    if result["stage"] in ACTIVE and time.time()-result["time"]>900:
        result["stage"]="failed"
    return result


def handle(h):
    def reply(status, **result):
        return h.send(status,json.dumps(result))
    if h.command=="GET":
        return reply(200,**snapshot())
    if (h.command!="POST" or h.headers.get("X-SDK-Update")!="1" or
        h.headers.get("Origin") not in ("http://"+h.headers.get("Host",""),
                                         "https://"+h.headers.get("Host","")) or
        h.headers.get("Content-Type","").split(";")[0]!="application/json" or
        h.headers.get("Transfer-Encoding")):
        return reply(403,error="origin")
    try:
        length=int(h.headers.get("Content-Length","0"))
        if not 0<length<=256:
            raise ValueError()
        body=json.loads(h.rfile.read(length))
        if not isinstance(body,dict) or body.get("action") not in ("check","install"):
            raise ValueError()
        install=body["action"]=="install"
        if set(body)!=({"action","build"} if install else {"action"}):
            raise ValueError()
    except (ValueError,TypeError):
        return reply(400,error="invalid")
    with LOCK:
        status=snapshot()
        if not status["enabled"]:
            return reply(503,error="disabled")
        if status["stage"] in ACTIVE:
            return reply(409,error="busy")
        if install and (type(body["build"]) is not int or
                        body["build"]!=status.get("latest") or body["build"]<=BUILD or
                        status["stage"] not in ("available","rolled_back","failed")):
            return reply(409,error="changed")
        body["id"]=secrets.token_hex(12)
        tmp=INBOX/body["id"]
        try:
            with tmp.open("x") as f:
                json.dump(body,f)
            os.link(tmp,INBOX/"request")
        except FileExistsError:
            return reply(409,error="busy")
        finally:
            tmp.unlink(missing_ok=True)
        return reply(202,id=body["id"])
