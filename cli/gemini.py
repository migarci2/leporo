"""Opt-in text and voice help for the local reader."""

import base64
from contextlib import closing
from graphlib import TopologicalSorter
from http.client import HTTPException, HTTPSConnection
import json
import os
import re

from examples.check import ROOT, TRIM, parse, slug
from . import antigravity


SPEC = json.loads((ROOT / "extension/extraction.json").read_text(encoding="utf-8"))
CONCEPT = SPEC["schema"]["properties"]["concepts"]["items"]
TUTOR = json.loads((ROOT / "src/experiences/tutor.json").read_text(encoding="utf-8"))
LIMITS = TUTOR["limits"]
MODEL = re.compile(r"gemini-[a-z0-9][a-z0-9.-]{0,80}")


def tutor(server):
    gemini = getattr(server, "gemini", False)
    source = "Antigravity" if getattr(server, "antigravity", False) else "Gemini" if gemini else None
    can = ["extract", "judge"] if source else []
    if gemini:
        can.extend(["speak", "listen"])
    return {"source": source, "can": can}


def valid_text(value, limit, multiline=False):
    # Match the extension's UTF-16 length limits, including supplementary characters.
    return (isinstance(value, str) and bool(re.search(r"[^\s\ufeff]", value))
            and len(value.encode("utf-16-le")) <= 2 * limit
            and (multiline or not re.search(r"[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]", value)))


def lines(value, limit):
    # Like the cloud server: JSON spells each control character with six.
    if not valid_text(value, limit, multiline=True) or "\0" in value:
        raise ValueError
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]", " ", value)


def audio(data, limit):
    if not isinstance(data, str) or not data:
        raise ValueError
    raw = base64.b64decode(data, validate=True)
    if len(raw) > limit or base64.b64encode(raw).decode() != data:
        raise ValueError
    return raw


def validate(ability, data):
    if not isinstance(data, dict):
        raise ValueError
    if ability == "extract":
        if data.keys() != {"title", "text"} or not valid_text(data["title"], 200):
            raise ValueError
        return {"title": data["title"], "text": lines(data["text"], 12000)}
    if ability == "judge":
        if (data.keys() != {"task", "points", "answer"} or not isinstance(data["points"], list)
                or not 1 <= len(data["points"]) <= LIMITS["points"]):
            raise ValueError
        return {"task": lines(data["task"], LIMITS["task"]), "points": [lines(point, LIMITS["point"]) for point in data["points"]],
                "answer": lines(data["answer"], LIMITS["answer"])}
    if ability == "speak":
        if (data.keys() != {"text"} or not valid_text(data["text"], LIMITS["speak"])
                or re.search(r"[\u2028\u2029]", data["text"])):
            raise ValueError
    elif ability == "listen":
        if data.keys() != {"audio", "type"} or data["type"] not in ("audio/webm", "audio/ogg", "audio/mp4"):
            raise ValueError
        audio(data["audio"], LIMITS["audio"])
    return data


def concepts(data):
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


def _ask(body, key, limit=131072):
    headers = {"Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20"}
    # A direct connection never follows a redirect with the API key or the excerpt.
    with closing(HTTPSConnection("generativelanguage.googleapis.com", timeout=30)) as client:
        client.request("POST", "/v1beta/interactions", json.dumps(body).encode(), headers)
        with client.getresponse() as response:
            if response.status != 200:
                raise ValueError
            raw = response.read(limit + 1)
            if len(raw) > limit:
                raise ValueError
    # The course JSON parser caps files at 2 MB, below the size of a base64 WAV.
    result = json.loads(raw.decode()) if body["response_format"]["type"] == "audio" else parse(raw.decode())
    step = result["steps"][-1]
    if result["status"] != "completed" or step["type"] != "model_output":
        raise ValueError
    part, = step["content"]
    if part["type"] != body["response_format"]["type"]:
        raise ValueError
    return part


def speak(text, model, key):
    part = _ask({
        "model": model,
        "input": [{"type": "user_input", "content": [{"type": "text", "text": text, "annotations": [
            {"type": "speech_metadata", "style": TUTOR["speak"]["style"]}
        ]}]}],
        "response_format": {"type": "audio"},
        "generation_config": {"speech_config": [{"voice": "Kore"}]},
    }, key, 4_100_000)
    wav = audio(part["data"], 3_000_000)
    if wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
        raise ValueError
    return wav


def answer(ability, data, model, key):
    if ability == "speak":
        return speak(data["text"], model, key)
    spec = SPEC if ability == "extract" else TUTOR[ability]
    if key is None:
        result = antigravity.ask(spec, data, model)
    else:
        if ability == "listen":
            mime = "audio/m4a" if data["type"] == "audio/mp4" else data["type"]
            content = [{"type": "audio", "data": data["audio"], "mime_type": mime}]
        else:
            content = json.dumps(data, ensure_ascii=False)
        body = {
            "model": model, "store": False, "system_instruction": "\n".join(spec["instructions"]),
            "input": content,
            "response_format": {"type": "text", "mime_type": "application/json", "schema": spec["schema"]},
        }
        if ability != "extract":
            body["generation_config"] = {"max_output_tokens": 1024}
        part = _ask(body, key)
        if not isinstance(part["text"], str):
            raise ValueError
        result = parse(part["text"])

    if ability == "extract":
        return {"format": "leporo-page/1", "title": data["title"], "concepts": concepts(result)}
    if ability == "listen":
        text = result["text"]
        if not isinstance(text, str):
            raise ValueError
        cut = text.encode("utf-16-le")[:2 * LIMITS["answer"]]
        return {"text": cut.decode("utf-16-le", errors="ignore")}
    if (not isinstance(result, dict) or result.keys() != {"points", "question"}
            or not isinstance(result["question"], str) or not isinstance(result["points"], list)
            or len(result["points"]) != len(data["points"])):
        raise ValueError
    for point in result["points"]:
        if (not isinstance(point, dict) or point.keys() != {"met", "quote"}
                or not isinstance(point["met"], bool) or not isinstance(point["quote"], str)):
            raise ValueError
    return result


def reply(handler, status, value, key=None):
    if isinstance(value, bytes):
        body, content_type = value, "audio/wav"
    else:
        body = json.dumps(value if status == 200 else {"error": value}).encode()
        content_type = "application/json; charset=utf-8"
    if key and key.encode() in body:
        return reply(handler, 502, "Gemini could not return a valid answer. Try again.")
    handler.send_response(status)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(body)


def handle_post(handler):
    handler.close_connection = True
    info = tutor(handler.server)
    ability = handler.path.removeprefix("/api/")
    article = ability == "extract"
    if not handler.path.startswith("/api/") or ability not in info["can"]:
        return reply(handler, 404, "Extraction is disabled. Start the local reader with --gemini." if article
                     else "This activity is disabled on the local reader.")
    headers = handler.headers
    if not handler.local_host() or headers.get_all("Origin") != ["http://" + headers["Host"]]:
        return reply(handler, 403, "Use the local Leporo app to extract an article." if article
                     else "Use the local Leporo app for this activity.")
    if len(headers.get_all("Content-Type", [])) != 1 or headers.get_content_type() != "application/json":
        return reply(handler, 415, "Send the article as JSON." if article else "Send the request as JSON.")
    length = headers.get("Content-Length", "")
    limit = 700000 if ability == "listen" else 80000
    if ("Transfer-Encoding" in headers or headers.get_all("Content-Length") != [length]
            or not re.fullmatch(r"[0-9]{1,6}", length) or not 0 < int(length) <= limit):
        return reply(handler, 413, "Send a single excerpt of up to 12,000 characters." if article
                     else "Send a single request within the size limit.")
    source = info["source"] if ability in ("extract", "judge") else "Gemini"
    if source == "Antigravity":
        key = None
        model = os.environ.get("ANTIGRAVITY_MODEL", "gemini-helium-low")
        if not MODEL.fullmatch(model):
            return reply(handler, 503, "Check ANTIGRAVITY_MODEL on the local server.")
    else:
        key = os.environ.get("GEMINI_API_KEY", "").strip()
        name, default = "GEMINI_MODEL", "gemini-3.5-flash-lite"
        if ability == "speak":
            name, default = "GEMINI_TTS_MODEL", "gemini-3.8-flash-lite-tts"
        model = os.environ.get(name, default)
        if not re.fullmatch(r"[\x21-\x7e]+", key) or not MODEL.fullmatch(model):
            return reply(handler, 503, f"Check GEMINI_API_KEY and {name} on the local server.")
    handler.connection.settimeout(5)
    try:
        raw = handler.rfile.read(int(length))
        if len(raw) != int(length):
            raise ValueError
        data = validate(ability, parse(raw.decode()))
    except TimeoutError:
        return reply(handler, 408, "The article upload timed out." if article else "The upload timed out.")
    except (ValueError, RecursionError):
        return reply(handler, 400, "Provide a title up to 200 characters and text up to 12,000 characters." if article
                     else "Check the fields and size of your request.")
    try:
        result = answer(ability, data, model, key)
    except antigravity.Busy:
        return reply(handler, 429, "Antigravity is busy. Try again in a moment.")
    except TimeoutError:
        return reply(handler, 504, f"{source} took too long to respond. Try a shorter excerpt." if article
                     else f"{source} took too long to respond. Try again.")
    except (OSError, HTTPException, ValueError, TypeError, KeyError, IndexError, RecursionError):
        return reply(handler, 502, f"{source} could not return a valid set of concepts. Try again or edit the outline."
                     if article else f"{source} could not return a valid answer. Try again.")
    if ability == "listen" and not result["text"].strip(TRIM):
        return reply(handler, 422, "Nobody could be heard. Try again closer to the microphone.")
    reply(handler, 200, result, key)
