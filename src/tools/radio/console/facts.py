"""Writes what the renders say (out/facts.json) and where their pieces lie (layout.json) into radio-console.js: facts.py PATH."""
import json, re, sys
PAGE = sys.argv[1]
facts, plan = json.load(open("out/facts.json")), json.load(open("layout.json")); s = open(PAGE).read()
num = lambda v: re.sub(r"(^|[\[ ])(-?)0\.", r"\1\2.", json.dumps(v)); few = lambda v: [round(x, 3) for x in v]
s = re.sub(r"const K = \{[^}]*\}, FAR = \[[^\]]*\];", "const K = {" + ", ".join(f"{k}: {num(v)}" for k, v in facts["k"].items()) + f"}}, FAR = {num(facts['far'])};", s)
parts = s.split("export const TALL = {"); assert len(parts) == 2
for i, name in enumerate(("radio-console", "radio-console-tall")):
    one = plan[name]; ink = "{" + ", ".join(f"{k}: {num(v)}" for k, v in facts["keys"][name]["cream"].items()) + "}"
    line = f"  keyStrip: {num(few(one['keyStrip']))}, paperStrip: {num(few(one['paperStrip']))}, coneStrips: {num([few(c) for c in one['coneStrips']])}, cones: {num(one['cones'])},\n  ink: {ink},\n"
    parts[i] = re.sub(r"  keyStrip: .*\n(  ink: .*\n)?", lambda _: line, parts[i])
open(PAGE, "w").write("export const TALL = {".join(parts))
