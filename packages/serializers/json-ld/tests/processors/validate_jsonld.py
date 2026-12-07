"""Procesador JSON-LD local: expande con contexto embebido y nunca descarga URLs."""

from __future__ import annotations

import json
import re
import sys
from typing import Any

REMOTE = re.compile(r"^https?://", re.I)


def collect_remote_contexts(value: Any, found: list[str]) -> None:
    if isinstance(value, str):
        if REMOTE.match(value.strip()):
            found.append(value)
        return
    if isinstance(value, list):
        for item in value:
            collect_remote_contexts(item, found)


def flatten_context(context: Any) -> list[dict[str, Any]]:
    if context is None:
        return []
    if isinstance(context, dict):
        return [context]
    if isinstance(context, list):
        objects: list[dict[str, Any]] = []
        for item in context:
            objects.extend(flatten_context(item))
        return objects
    raise SystemExit("remote or invalid @context")


def expand_compact(value: str, prefixes: dict[str, str], vocab: str | None) -> str:
    if value.startswith("@") or "://" in value:
        return value
    if ":" in value:
        prefix, local = value.split(":", 1)
        if prefix in prefixes:
            return prefixes[prefix] + local
    if vocab:
        return vocab + value
    return value


def process_context(context: Any) -> dict[str, Any]:
    prefixes: dict[str, str] = {}
    terms: dict[str, str] = {}
    vocab: str | None = None
    for obj in flatten_context(context):
        for key, raw in obj.items():
            if key == "@vocab" and isinstance(raw, str):
                vocab = expand_compact(raw, prefixes, vocab)
                continue
            if key.startswith("@"):
                continue
            if isinstance(raw, str):
                if raw.startswith("@"):
                    continue
                expanded = expand_compact(raw, prefixes, vocab)
                if raw.endswith(("/", "#", ":")) or "://" in raw:
                    prefixes[key] = expanded
                terms[key] = expanded
            elif isinstance(raw, dict) and isinstance(raw.get("@id"), str):
                terms[key] = expand_compact(raw["@id"], prefixes, vocab)
    return {"prefixes": prefixes, "terms": terms, "vocab": vocab}


def expand_term(term: str, ctx: dict[str, Any]) -> str:
    if term.startswith("@"):
        return term
    if term in ctx["terms"]:
        return ctx["terms"][term]
    return expand_compact(term, ctx["prefixes"], ctx["vocab"])


def expand_value(value: Any, ctx: dict[str, Any]) -> Any:
    if isinstance(value, list):
        return [expand_value(item, ctx) for item in value]
    if not isinstance(value, dict):
        return value
    if "@value" in value and set(value.keys()) <= {"@value", "@type", "@language"}:
        return value["@value"]
    result: dict[str, Any] = {}
    for key, nested in value.items():
        expanded_key = key if key.startswith("@") else expand_term(key, ctx)
        if key == "@type":
            if isinstance(nested, list):
                result[expanded_key] = [
                    expand_term(item, ctx) if isinstance(item, str) else item
                    for item in nested
                ]
            elif isinstance(nested, str):
                result[expanded_key] = expand_term(nested, ctx)
            else:
                result[expanded_key] = nested
            continue
        result[expanded_key] = expand_value(nested, ctx)
    return result


def main() -> None:
    document = json.load(sys.stdin)
    remotes: list[str] = []
    collect_remote_contexts(document.get("@context"), remotes)
    if remotes:
        json.dump({"ok": False, "error": "remote-context", "urls": remotes}, sys.stdout)
        raise SystemExit(2)
    ctx = process_context(document.get("@context"))
    graph = document.get("@graph")
    if not isinstance(graph, list):
        raise SystemExit("missing @graph")
    expanded = [expand_value(node, ctx) for node in graph]
    json.dump({"ok": True, "expanded": expanded, "remoteContexts": remotes}, sys.stdout)


if __name__ == "__main__":
    main()
