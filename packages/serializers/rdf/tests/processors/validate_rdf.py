"""Procesador RDF local (stdlib): parsea Turtle de una tripleta por línea y N-Quads."""

from __future__ import annotations

import json
import re
import sys
from typing import Any

PREFIX = re.compile(r"^@prefix\s+(\w+):\s+<([^>]+)>\s*\.\s*$")
IRI = re.compile(r"<([^>]*)>")
LITERAL = re.compile(r'^"(.*)"(?:\^\^(?:<([^>]+)>|([\w]+:[\w]+)))?$', re.S)


def unescape(value: str) -> str:
    return (
        value.replace("\\n", "\n")
        .replace("\\r", "\r")
        .replace("\\t", "\t")
        .replace('\\"', '"')
        .replace("\\\\", "\\")
    )


def expand(token: str, prefixes: dict[str, str]) -> str:
    if token.startswith("<") and token.endswith(">"):
        return token[1:-1]
    if ":" in token:
        prefix, local = token.split(":", 1)
        if prefix in prefixes:
            return prefixes[prefix] + local
    raise SystemExit(f"cannot expand {token}")


def parse_object(token: str, prefixes: dict[str, str]) -> dict[str, str]:
    if token.startswith('"'):
        match = LITERAL.match(token)
        if not match:
            raise SystemExit(f"invalid literal {token}")
        datatype = match.group(2)
        if datatype is None and match.group(3):
            datatype = expand(match.group(3), prefixes)
        return {
            "termType": "Literal",
            "value": unescape(match.group(1)),
            "datatype": datatype or "http://www.w3.org/2001/XMLSchema#string",
        }
    return {"termType": "NamedNode", "value": expand(token, prefixes)}


def tokenize(line: str) -> list[str]:
    tokens: list[str] = []
    i = 0
    while i < len(line):
        ch = line[i]
        if ch.isspace():
            i += 1
            continue
        if ch == "<":
            end = line.index(">", i)
            tokens.append(line[i : end + 1])
            i = end + 1
            continue
        if ch == '"':
            j = i + 1
            escaped = False
            while j < len(line):
                cur = line[j]
                if escaped:
                    escaped = False
                    j += 1
                    continue
                if cur == "\\":
                    escaped = True
                    j += 1
                    continue
                if cur == '"':
                    break
                j += 1
            end = j + 1
            if line.startswith("^^", end):
                end += 2
                if end < len(line) and line[end] == "<":
                    end = line.index(">", end) + 1
                else:
                    m = re.match(r"[^\s]+", line[end:])
                    end += len(m.group(0) if m else "")
            tokens.append(line[i:end])
            i = end
            continue
        m = re.match(r"[^\s]+", line[i:])
        token = m.group(0) if m else ""
        tokens.append(token)
        i += len(token)
    return tokens


def parse_turtle(text: str) -> list[dict[str, Any]]:
    prefixes: dict[str, str] = {}
    quads: list[dict[str, Any]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        prefix = PREFIX.match(line)
        if prefix:
            prefixes[prefix.group(1)] = prefix.group(2)
            continue
        tokens = tokenize(line)
        if tokens[-1] != ".":
            raise SystemExit(f"expected '.': {line}")
        subject, predicate, obj = tokens[0], tokens[1], tokens[2]
        quads.append(
            {
                "subject": expand(subject, prefixes),
                "predicate": expand(predicate, prefixes),
                "object": parse_object(obj, prefixes),
            }
        )
    return quads


def parse_nquads(text: str) -> list[dict[str, Any]]:
    quads: list[dict[str, Any]] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        tokens = tokenize(line)
        if tokens[-1] != ".":
            raise SystemExit(f"expected '.': {line}")
        terms = tokens[:-1]
        if len(terms) != 4:
            raise SystemExit(f"nquads needs 4 terms: {line}")
        quads.append(
            {
                "subject": expand(terms[0], {}),
                "predicate": expand(terms[1], {}),
                "object": parse_object(terms[2], {}),
                "graph": expand(terms[3], {}),
            }
        )
    return quads


def main() -> None:
    fmt = sys.argv[1] if len(sys.argv) > 1 else "turtle"
    text = sys.stdin.read()
    if fmt == "turtle":
        quads = parse_turtle(text)
    elif fmt == "nquads":
        quads = parse_nquads(text)
    else:
        raise SystemExit(f"unknown format {fmt}")
    json.dump({"ok": True, "quads": quads, "count": len(quads)}, sys.stdout)


if __name__ == "__main__":
    main()
