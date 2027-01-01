"""Opt-in article extraction for the local reader. No page or model output is stored."""

from contextlib import closing
from graphlib import TopologicalSorter
from http.client import HTTPException, HTTPSConnection
import json
import os
from pathlib import Path
import re

from examples.check import parse, slug


SPEC = json.loads((Path(__file__).resolve().parents[1] / "extension/extraction.json").read_text(encoding="utf-8"))
SCHEMA = SPEC["schema"]
CONCEPT = SCHEMA["properties"]["concepts"]["items"]
INSTRUCTIONS = "\n".join(SPEC["instructions"])


def valid_text(value, limit, multiline=False):
    # Match the extension's UTF-16 length limits, including supplementary characters.
    return (isinstance(value, str) and bool(re.search(r"[^\s\ufeff]", value))
            and len(value.encode("utf-16-le")) <= 2 * limit
            and (multiline or not re.search(r"[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", value)))


def concepts(result):
    step = result["steps"][-1]
    if result["status"] != "completed" or step["type"] != "model_output":
        raise ValueError
    part, = step["content"]
    if part["type"] != "text" or not isinstance(part["text"], str):
        raise ValueError
    data = parse(part["text"])
    if not isinstance(data, dict) or data.keys() != {"concepts"}:
        raise ValueError
    items = data["concepts"]
    if not isinstance(items, list) or not 1 <= len(items) <= 8:
        raise ValueError
    graph = {}
    for item in items:
        if not isinstance(item, dict) or item.keys() != CONCEPT["properties"].keys():
            raise ValueError
        name, refs = item["id"], item["requires"]
        if (not slug(name) or name in graph or not valid_text(item["title"], 200)
                or not valid_text(item["summary"], 700) or not isinstance(refs, list)
                or len(refs) > 8 or not all(map(slug, refs)) or len(refs) != len(set(refs))):
            raise ValueError
        graph[name] = refs
    TopologicalSorter(graph).prepare()  # Reject cycles, including self-links.
    return items


def extract(article, model, key):
    body = {
        "model": model, "store": False, "system_instruction": INSTRUCTIONS,
        "input": json.dumps(article, ensure_ascii=False),
        "response_format": {"type": "text", "mime_type": "application/json", "schema": SCHEMA},
    }
    headers = {"Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20"}
    # A direct connection never follows a redirect with the API key or the excerpt.
    with closing(HTTPSConnection("generativelanguage.googleapis.com", timeout=30)) as client:
        client.request("POST", "/v1beta/interactions", json.dumps(body).encode(), headers)
        with client.getresponse() as response:
            if response.status != 200:
                raise ValueError
            raw = response.read(131073)
            if len(raw) > 131072:
                raise ValueError
    return {"format": "leporo-page/1", "title": article["title"], "concepts": concepts(parse(raw.decode()))}


def handle_post(handler):
    def reply(status, value):
        body = json.dumps(value if status == 200 else {"error": value}, ensure_ascii=False).encode()
        handler.send_response(status)
        handler.send_header("Content-Type", "application/json; charset=utf-8")
        handler.send_header("Content-Length", str(len(body)))
        handler.end_headers()
        handler.wfile.write(body)

    handler.close_connection = True
    if handler.path != "/api/extract" or not getattr(handler.server, "gemini", False):
        return reply(404, "Extraction is disabled. Start the local reader with --gemini.")
    headers = handler.headers
    port = handler.server.server_port
    host = headers.get("Host")
    if (host not in {f"127.0.0.1:{port}", f"localhost:{port}"} or headers.get_all("Host") != [host]
            or headers.get_all("Origin") != ["http://" + host]):
        return reply(403, "Use the local Leporo app to extract an article.")
    if len(headers.get_all("Content-Type", [])) != 1 or headers.get_content_type() != "application/json":
        return reply(415, "Send the article as JSON.")
    length = headers.get("Content-Length", "")
    if ("Transfer-Encoding" in headers or headers.get_all("Content-Length") != [length]
            or not re.fullmatch(r"[0-9]{1,6}", length) or not 0 < int(length) <= 80000):
        return reply(413, "Send a single excerpt of up to 12,000 characters.")
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite")
    if not re.fullmatch(r"[\x21-\x7e]+", key) or not re.fullmatch(r"gemini-[a-z0-9][a-z0-9.-]{0,80}", model):
        return reply(503, "Check GEMINI_API_KEY and GEMINI_MODEL on the local server.")
    handler.connection.settimeout(5)
    try:
        raw = handler.rfile.read(int(length))
        if len(raw) != int(length):
            raise ValueError
        article = parse(raw.decode())
        if (not isinstance(article, dict) or article.keys() != {"title", "text"}
                or not valid_text(article["title"], 200) or not valid_text(article["text"], 12000, multiline=True)):
            raise ValueError
    except TimeoutError:
        return reply(408, "The article upload timed out.")
    except (ValueError, RecursionError):
        return reply(400, "Provide a title up to 200 characters and text up to 12,000 characters.")
    try:
        page = extract(article, model, key)
    except TimeoutError:
        return reply(504, "Gemini took too long to respond. Try a shorter excerpt.")
    except (OSError, HTTPException, ValueError, TypeError, KeyError, IndexError, RecursionError):
        return reply(502, "Gemini could not return a valid set of concepts. Try again or edit the outline.")
    reply(200, page)
