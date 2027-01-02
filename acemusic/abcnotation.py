"""Read the notes of a tune in ABC notation as `musicxml.read_beats` gives those of a MusicXML file.

What says when a note sounds and which one it is: keys and modes, accidentals, lengths, broken
rhythm, tuplets, chords, ties, repeats with their endings and several voices; with the names of
the chords and of the sections. Grace notes, ornaments and words are passed over.
"""

import re

from .cover.transpose import ACCIDENTAL, Key
from .musicxml import SEMITONES, Measure, play

LENGTH = r"(\d*)(/*)(\d*)"
NOTE = r"(\^\^|__|[\^_=])?([A-Ga-g])([,']*)" + LENGTH + "(-?)"
TOKEN = re.compile(
    r'"(?P<quote>[^"]*)"|![^!]*!|\+[^+]*\+|\{[^}]*\}|&[^|]*'
    r"|\[(?P<field>[A-Za-z]):(?P<value>[^\]]*)\]"
    r"|(?P<bar>\[\||:*\|[|\]:]*|::+)(?:\s*\[(?P<ending>\d[\d,-]*)|(?P<plain>\d[\d,-]*))?|\[(?P<next>\d[\d,-]*)"
    r"|\((?P<tuplet>\d)(?::(?P<time>\d*))?(?::(?P<count>\d*))?"
    rf"|\[(?P<chord>[^\]|]*)\](?P<each>\d*/*\d*)|(?P<rest>[zxZX])(?P<lasts>\d*/*\d*)|(?P<note>{NOTE.replace('(', '(?:')})"
    r"|(?P<broken>>+|<+)"
)
# How chords are called, by the beginning of what stands after the root.
CHORDS = (
    (r"m7?\(?(?:b5|-5)|ø", "m7b5"),
    (r"(?:dim|°|o)7", "dim7"),
    (r"dim|°|o", "dim"),
    (r"(?:mi?n?|-)\(?(?:maj|M|Δ)", "m(maj7)"),
    (r"(?:maj?|M)[79]|(?:maj|M)1|Δ", "maj7"),
    (r"(?:mi?n?|-)(?:7|9|1)", "m7"),
    (r"(?:mi?n?|-)6", "m6"),
    (r"m(?!a)|-", "m"),
    (r"aug|\+", "aug"),
    (r"(?:7|9|1\d)\(?sus", "7sus4"),
    (r"sus2", "sus2"),
    (r"sus", "sus4"),
    (r"7|9|1\d", "7"),
    (r"6", "6"),
)
CHORD = re.compile(
    r"\(?([A-G])([#b♯♭]?)((?:maj|min|mi|ma|m|M|dim|aug|sus|add|alt|no|[\d+\-°oøΔ()#b♯♭, ])*)(?:/([A-G][#b♯♭]?))?\)?"
)


def _length(text) -> float:
    number, slashes, below = re.fullmatch(LENGTH, text).groups()
    return int(number or 1) / (int(below or 2 ** len(slashes)) or 1 if slashes else 1)


def _meter(value):
    value = {"C": "4/4", "C|": "2/2"}.get(value, value)
    found = re.match(r"\(?([\d+ ]+)\)?\s*/\s*(1|2|4|8|16|32)\b", value)
    beats = sum(map(int, re.findall(r"\d+", found[1]))) if found else 0
    return (beats, int(found[2])) if beats else None


def _tempo(value):
    found = re.search(r"(?:(\d+)/(\d+)\s*=\s*)?(\d+(?:\.\d+)?)$", re.sub(r'"[^"]*"', "", value).strip())
    return float(found[3]) * (4 * int(found[1]) / int(found[2]) if found[1] else 1) if found else None


def _chord(text):
    """A chord as the other readers call it. None where there is none, False for other words."""
    if re.fullmatch(r"\s*N\.?\s*C\.?\s*", text):
        return None
    found = CHORD.fullmatch(text.strip())
    if not found:
        return False
    root, sign, kind, bass = found.groups()
    kind = next((name for words, name in CHORDS if re.match(words, kind.strip())), "")
    return (root + sign + kind + (f"/{bass}" if bass else "")).replace("♯", "#").replace("♭", "b")


class _Voice:
    """One voice as far as it is read, with times from the beginning of the measure it is in."""

    def __init__(self, meter, unit, key, words=""):
        self.meter, self.unit = meter, unit
        self.measures, self.ending, self.tied = [], False, {}
        self.measure, self.at = Measure(), 0.0
        self.measure.meter = meter
        self.sign(key)
        self.fresh()
        self.say(words)

    def say(self, words):
        """What stands after the name of a voice."""
        said = {name: text.strip('"') for name, text in re.findall(r'([\w-]+)\s*=\s*("[^"]*"|\S+)', words)}
        number = re.compile(r"[+-]?\d+")
        if words or not hasattr(self, "name"):
            self.name = said.get("name") or said.get("nm") or getattr(self, "name", "")
            self.drums = "perc" in words
            self.shift = 12 * int((number.search(said.get("octave", "")) or ["0"])[0])
            self.shift += int((number.search(said.get("transpose", "")) or ["0"])[0])

    def fresh(self):
        self.bent, self.longer, self.tuplet, self.last = {}, 1.0, None, None

    def sign(self, key):
        self.signature = key.signature()
        mode = None if key.tonic is None else key.fifths - key.tonic_fifths
        self.measure.key = (key.fifths, {0: "major", -3: "minor"}.get(mode))

    def full(self):
        return self.meter[0] * 4 / self.meter[1]

    def done(self):
        """The measure before the place that is read, ended here if anything was in it."""
        if self.at:
            self.measure.length = self.at
            self.measures.append(self.measure)
            self.measure, self.at = Measure(), 0.0
            self.fresh()
        return self.measures[-1] if self.measures else Measure()

    def bar(self, line, ending):
        before = self.done()
        if line.startswith(":"):
            before.backward = 0
        if self.ending and (ending or re.search(r"[:\]]|\|\|", line)):
            before.ending, self.ending = (set(), "stop", before.ending), False
        if line.endswith(":"):
            self.measure.forward = True
        if ending:
            spans = re.findall(r"(\d+)(?:-(\d+))?", ending)
            numbers = {one for first, last in spans for one in range(int(first), int(last or first) + 1)}
            self.measure.ending, self.ending = (numbers, "start", self.measure.ending), True

    def sound(self, notes, lasts):
        """Notes that begin together, or a rest, for so many units."""
        lasts *= self.unit * self.longer
        self.longer = 1.0
        if self.tuplet:
            factor, left = self.tuplet
            lasts *= factor
            self.tuplet = (factor, left - 1) if left > 1 else None
        held, self.tied = self.tied, {}
        each = [_length("".join(one[3:6])) for one in notes]
        self.last = len(self.measure.notes), self.at, lasts * (each[0] if each else 1)
        for (accidental, letter, marks, *_, tie), length in zip(notes, each):
            place = letter.upper(), letter.islower() + marks.count("'") - marks.count(",")
            if accidental:
                self.bent[place] = ACCIDENTAL[accidental]
            bent = self.bent.get(place, held.get(place, self.signature.get(place[0], 0)))
            if tie:
                self.tied[place] = bent
            pitch = None if self.drums else 60 + SEMITONES[place[0]] + bent + 12 * place[1] + self.shift
            ties = {"stop", "start"} if tie else {"stop"}
            self.measure.notes.append((self.at, self.at + lasts * length, pitch, 1, ties, {}))
        self.at += self.last[2]

    def dotted(self, signs):
        """A note that takes half of the next one, or gives it half of its own."""
        if self.last:
            first, start, lasts = self.last
            less = 0.5 ** len(signs)
            factor, self.longer = (2 - less, less) if signs[0] == ">" else (less, 2 - less)
            self.measure.notes[first:] = [
                (begin, begin + (end - begin) * factor, *rest) for begin, end, *rest in self.measure.notes[first:]
            ]
            self.at, self.last = start + lasts * factor, None


def read_beats(text):
    """{"title", "parts", "bars", "tempos", "keys", "chords", "marks"}, all times in quarter notes."""
    header = {"M": "C", "K": "C"}
    declared, voices, voice = {}, {}, None

    def chosen(value):
        """The voice a V: field names, or the first one where music begins without such a field."""
        name, _, words = (value.strip() or next(iter(declared), "")).partition(" ")
        if name not in voices:
            meter = _meter(header["M"]) or (4, 4)
            unit = re.match(r"(\d+)/(\d+)", header.get("L", ""))
            unit = int(unit[1]) / int(unit[2]) if unit else 1 / 16 if meter[0] / meter[1] < 0.75 else 1 / 8
            voices[name] = _Voice(meter, unit * 4, Key(header["K"].strip()), declared.get(name, ""))
            if len(voices) == 1 and (tempo := _tempo(header.get("Q", ""))):
                voices[name].measure.tempos.append((0.0, tempo))
        voices[name].say(words)
        return voices[name]

    def field(name, value):
        nonlocal voice
        value = value.strip()
        if name == "V":
            voice = chosen(value)
            return
        voice = voice or chosen("")
        if name == "M" and _meter(value):
            voice.meter = voice.measure.meter = _meter(value)
        elif name == "L" and (unit := re.match(r"(\d+)/(\d+)", value)):
            voice.unit = int(unit[1]) * 4 / int(unit[2])
        elif name == "K":
            voice.sign(Key(value))
        elif name == "Q" and (tempo := _tempo(value)):
            voice.measure.tempos.append((voice.at, tempo))
        elif name == "P":
            voice.measure.marks.append((voice.at, value))

    playing, keyed = False, re.search(r"(?m)^\s*K:", text)
    for line in text.splitlines():
        said = re.match(r"\s*([A-Za-z]):(.*)", line)
        # A tune without a key line is in C and begins with its first line of notes.
        playing = playing or not (keyed or said or line.strip()[:1] in ("", "%"))
        if not playing:
            if said:
                value = said[2].partition("%")[0].strip()
                if said[1] == "V":
                    declared[value.partition(" ")[0]] = value.partition(" ")[2]
                else:
                    header.setdefault("T", value) if said[1] == "T" else header.update({said[1]: value})
                playing = said[1] == "K"
            continue
        if said:
            field(said[1], said[2].partition("%")[0])
            continue
        if re.match(r"\s*%(?!%)", line):
            field("P", line.strip(" %"))
            continue
        for token in TOKEN.finditer(re.match(r'(?:"[^"]*"|[^"%])*', line)[0]):
            if token["field"]:
                field(token["field"], token["value"])
                continue
            voice = voice or chosen("")
            if token["quote"] is not None:
                chord = _chord(token["quote"])
                if chord is not False:
                    voice.measure.chords.append((voice.at, chord))
                else:
                    voice.measure.marks.append((voice.at, token["quote"].lstrip("^_<>@")))
            elif token["bar"] or token["next"]:
                voice.bar(token["bar"] or "", token["ending"] or token["plain"] or token["next"])
            elif token["tuplet"]:
                size = int(token["tuplet"])
                usual = {2: 3, 3: 2, 4: 3, 6: 2, 8: 3}.get(
                    size, 3 if voice.meter[1] == 8 and not voice.meter[0] % 3 else 2
                )
                if size:
                    voice.tuplet = int(token["time"] or usual) / size, int(token["count"] or size)
            elif token["chord"] is not None:
                voice.sound(re.findall(NOTE, token["chord"]), _length(token["each"]))
            elif token["rest"] in ("Z", "X"):
                for _ in range(int(_length(token["lasts"]))):
                    voice.done()
                    voice.at = voice.full()
            elif token["rest"]:
                voice.sound([], _length(token["lasts"]))
            elif token["note"]:
                voice.sound(re.findall(NOTE, token["note"]), 1)
            elif token["broken"]:
                voice.dotted(token["broken"])
    for one in voices.values():
        one.done()
    named = {name: (one.name or (name if len(voices) > 1 else ""), 0) for name, one in voices.items()}
    return play({name: one.measures for name, one in voices.items() if one.measures}, named, header.get("T", ""))
