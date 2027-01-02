"""Read the notes of a MusicXML file (.musicxml, .xml, or .mxl packed) as `midi.read_beats` gives those of a MIDI file.

Times are in quarter notes, in the order the music is played: repeats, endings, D.C., D.S. and
codas are written out. A score also has bars, chord names and a title of its own.
"""

from io import BytesIO
import re
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile

MAX_BYTES = 64_000_000
MAX_BARS = 4000  # a repeat that leads to itself ends here
SEMITONES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
UNITS = {"whole": 4, "half": 2, "quarter": 1, "eighth": 0.5, "16th": 0.25}
# Kinds of chords in the names a score uses; the others are written as their triad.
KINDS = {
    "major": "",
    "minor": "m",
    "augmented": "aug",
    "diminished": "dim",
    "dominant": "7",
    "major-seventh": "maj7",
    "minor-seventh": "m7",
    "diminished-seventh": "dim7",
    "augmented-seventh": "aug",
    "half-diminished": "m7b5",
    "major-minor": "m(maj7)",
    "major-sixth": "6",
    "minor-sixth": "m6",
    "suspended-second": "sus2",
    "suspended-fourth": "sus4",
}


def _root(data):
    if data[:2] == b"PK":
        try:
            with ZipFile(BytesIO(data)) as packed:
                names = [name for name in packed.namelist() if not name.startswith("META-INF/")]
                if "META-INF/container.xml" in packed.namelist():
                    listed = ElementTree.fromstring(packed.read("META-INF/container.xml")).iter()
                    first = next((one.get("full-path") for one in listed if one.get("full-path")), None)
                    names.sort(key=lambda name: name != first)
                name = next((name for name in names if name.lower().endswith((".xml", ".musicxml"))), None)
                if name is None or packed.getinfo(name).file_size > MAX_BYTES:
                    raise ValueError("Choose a MIDI or MusicXML file")
                data = packed.read(name)
        except BadZipFile:
            raise ValueError("The file is damaged") from None
    if b"<!ENTITY" in data:
        raise ValueError("The file is damaged")
    try:
        root = ElementTree.fromstring(data)
    except ElementTree.ParseError:
        raise ValueError("Choose a MIDI or MusicXML file") from None
    if root.tag not in ("score-partwise", "score-timewise"):
        raise ValueError("Choose a MIDI or MusicXML file")
    return root


def _number(node, path, default=0.0):
    try:
        return float(node.findtext(path, "").strip())
    except ValueError:
        return default


class Measure:
    """What one measure of a part holds, with times from its beginning."""

    def __init__(self):
        self.notes, self.chords, self.marks, self.tempos, self.length = [], [], [], [], 0.0
        self.meter = self.key = None
        self.forward = self.segno = self.coda = self.tocoda = self.fine = self.dacapo = self.dalsegno = False
        self.backward = self.ending = None


def _chord(node):
    step = node.findtext("root/root-step")
    kind = (node.findtext("kind") or "").strip()
    if not step or kind == "none":
        return None

    def name(path):
        alter = round(_number(node, f"{path}-alter"))
        return node.findtext(f"{path}-step").strip() + ("#" if alter > 0 else "b" if alter < 0 else "")

    quality = KINDS.get(kind)
    if quality is None:
        quality = next((q for word, q in (("major", "maj7"), ("minor", "m7"), ("dominant", "7")) if word in kind), "")
    return name("root/root") + quality + ("/" + name("bass/bass") if node.findtext("bass/bass-step") else "")


def _tempo(node):
    sound = node if node.tag == "sound" else node.find("sound")
    if sound is not None and sound.get("tempo"):
        try:
            return float(sound.get("tempo"))
        except ValueError:
            return None
    beat = node.find(".//metronome")
    if beat is None or beat.findtext("beat-unit") not in UNITS:
        return None
    figure = re.search(r"\d+(?:\.\d+)?", beat.findtext("per-minute") or "")
    dots = len(beat.findall("beat-unit-dot"))
    return float(figure[0]) * UNITS[beat.findtext("beat-unit")] * (2 - 0.5**dots) if figure else None


def _lyrics(note):
    """The syllable of each verse, with a space after the last of a word."""
    sung = {}
    for place, lyric in enumerate(note.findall("lyric"), 1):
        text = ""
        for one in lyric:
            if one.tag == "elision":
                text += " "
            elif one.tag == "text":
                text += one.text or ""
        if text.strip():
            syllabic = (lyric.findall("syllabic") or [None])[-1]
            open_word = syllabic is not None and syllabic.text in ("begin", "middle")
            verse = re.search(r"\d+", lyric.get("number") or "")
            sung[int(verse[0]) if verse else place] = text.strip() + ("" if open_word else " ")
    return sung


def _measures(nodes):
    result, divisions, shift = [], 1.0, 0
    for node in nodes:
        measure = Measure()
        measure.implicit = node.get("implicit") == "yes"
        at = begun = 0.0
        for item in node:
            if item.tag == "attributes":
                divisions = _number(item, "divisions", divisions) or divisions
                if item.find("time/beats") is not None and item.findtext("time/beat-type"):
                    beats = re.findall(r"\d+", item.findtext("time/beats"))
                    unit = int(_number(item, "time/beat-type", 4)) or 4
                    if beats and unit in (1, 2, 4, 8, 16, 32):
                        measure.meter = (sum(map(int, beats)), unit)
                if item.findtext("key/fifths"):
                    measure.key = (int(_number(item, "key/fifths")), item.findtext("key/mode"))
                if item.find("transpose") is not None:
                    shift = round(_number(item, "transpose/chromatic") + 12 * _number(item, "transpose/octave-change"))
            elif item.tag in ("backup", "forward"):
                at = max(0.0, at + _number(item, "duration") / divisions * (1 if item.tag == "forward" else -1))
            elif item.tag == "note":
                lasts = _number(item, "duration") / divisions
                chord = item.find("chord") is not None
                start = begun if chord else at
                if not chord:
                    begun, at = at, at + lasts
                if item.find("grace") is not None or item.find("cue") is not None or not lasts:
                    continue
                step = (item.findtext("pitch/step") or "").strip()
                if step not in SEMITONES and item.find("unpitched") is None:
                    continue
                pitch = None
                if step in SEMITONES:
                    octave = int(_number(item, "pitch/octave", 4))
                    pitch = SEMITONES[step] + round(_number(item, "pitch/alter")) + 12 * (octave + 1) + shift
                ties = {tie.get("type") for tie in item.findall("tie")}
                staff = int(_number(item, "staff", 1))
                measure.notes.append((start, start + lasts, pitch, staff, ties, _lyrics(item)))
            elif item.tag == "harmony":
                measure.chords.append((at + _number(item, "offset") / divisions, _chord(item)))
            elif item.tag in ("direction", "sound"):
                place = at + _number(item, "offset") / divisions
                if tempo := _tempo(item):
                    measure.tempos.append((place, tempo))
                for word in item.findall(".//rehearsal"):
                    measure.marks.append((place, (word.text or "").strip()))
                sound = item if item.tag == "sound" else item.find("sound")
                said = sound.attrib if sound is not None else {}
                measure.segno |= "segno" in said or item.find(".//segno") is not None
                measure.coda |= "coda" in said or item.find(".//coda") is not None and "tocoda" not in said
                for name in ("tocoda", "fine", "dacapo", "dalsegno"):
                    if said.get(name, "no") != "no":
                        setattr(measure, name, True)
            elif item.tag == "barline":
                repeat, ending = item.find("repeat"), item.find("ending")
                if repeat is not None and repeat.get("direction") == "forward":
                    measure.forward = True
                elif repeat is not None:
                    measure.backward = int(repeat.get("times") or 0)
                if ending is not None:
                    numbers = {int(n) for n in re.findall(r"\d+", ending.get("number") or "")}
                    measure.ending = (numbers, ending.get("type"), measure.ending)
            measure.length = max(measure.length, at)
        result.append(measure)
    return result


def _endings(measures):
    """The numbers of the ending each measure is in, and the highest of the endings that follow one another."""
    numbers, current = [], None
    for measure in measures:
        said, mark = [], measure.ending
        while mark:
            said, mark = [mark[:2], *said], mark[2]
        for found, kind in said:
            if kind == "start":
                current = found or None
        numbers.append(current)
        if any(kind != "start" for _, kind in said):
            current = None
    highest, run = [0] * len(numbers), []
    for index, found in [*enumerate(numbers), (len(numbers), None)]:
        if found:
            run.append(index)
            continue
        for one in run:
            highest[one] = max(max(numbers[k]) for k in run)
        run = []
    return numbers, highest


def _played(measures):
    """Every measure in the order it is played, with how often the passage has begun."""
    numbers, highest = _endings(measures)
    order, index, start, turn, jumped = [], 0, 0, 1, False
    while index < len(measures) and len(order) < MAX_BARS:
        measure = measures[index]
        if measure.forward and start != index:
            start, turn = index, 1
        if numbers[index] and (highest[index] if jumped else turn) not in numbers[index]:
            index += 1
            continue
        order.append((index, turn))
        if jumped and measure.fine:
            break
        if jumped and measure.tocoda:
            after = [k for k in range(index + 1, len(measures)) if measures[k].coda]
            if after:
                index = after[0]
                continue
        if measure.backward is not None and not jumped:
            if turn < (measure.backward or highest[index] or 2):
                turn, index = turn + 1, start
                continue
            start, turn = index + 1, 1
        elif (
            numbers[index]
            and highest[index] in numbers[index]
            and (index + 1 == len(measures) or numbers[index + 1] is not numbers[index])
        ):
            start, turn = index + 1, 1
        if (measure.dacapo or measure.dalsegno) and not jumped:
            signs = [k for k, one in enumerate(measures[: index + 1]) if one.segno]
            index, jumped = signs[-1] if measure.dalsegno and signs else 0, True
            continue
        index += 1
    return order


def _bars(measures, order):
    """The bars as [(start, beats, unit)] and where each measure that is played begins in them."""
    bars, starts, at, meter, open_bar = [], [], 0.0, (4, 4), None
    meters = []
    for measure in measures:
        meter = measure.meter or meter
        meters.append(meter)
    for place, (index, _) in enumerate(order):
        beats, unit = meters[index]
        beat = 4 / unit
        full, lasts = beats * beat, measures[index].length
        if open_bar is not None and open_bar + lasts <= full + 1e-6:
            # The second half of a bar that a repeat or a pickup divides.
            bars[-1] = (bars[-1][0], beats, unit)
            starts.append(bars[-1][0] + full - lasts)
            at, open_bar = bars[-1][0] + full, None
            continue
        open_bar = None
        short = 1e-6 < lasts < full - 1e-6
        if short and place == 0:
            # A pickup ends its bar; what comes before is silent.
            bars.append((at, beats, unit))
            starts.append(at + full - lasts)
            at += full
            continue
        if short and place + 1 < len(order) and abs(lasts / beat - round(lasts / beat)) < 1e-6:
            bars.append((at, round(lasts / beat), unit))
            open_bar = lasts
        else:
            count = max(beats, int(-(-(lasts - 1e-6) // beat)))
            bars.append((at, count, unit))
        starts.append(at)
        at += bars[-1][1] * beat
    return bars, starts


def read_beats(data):
    """{"title", "parts", "bars", "tempos", "keys", "chords", "marks"}, all times in quarter notes."""
    root = _root(bytes(data))
    written = {}
    if root.tag == "score-partwise":
        for part in root.findall("part"):
            written[part.get("id")] = part.findall("measure")
    else:
        for measure in root.findall("measure"):
            for part in measure.findall("part"):
                part.attrib.update(implicit=measure.get("implicit", "no"))
                written.setdefault(part.get("id"), []).append(part)
    names = {}
    for one in root.findall("part-list/score-part"):
        program = _number(one, "midi-instrument/midi-program", 1)
        names[one.get("id")] = ((one.findtext("part-name") or "").strip(), max(0, int(program) - 1))
    title = (root.findtext("work/work-title") or root.findtext("movement-title") or "").strip()
    return play({name: _measures(nodes) for name, nodes in written.items()}, names, title)


def play(parts, names, title=""):
    """What `read_beats` gives, out of the measures of every part as they are printed."""
    if not parts:
        raise ValueError("The file has no notes to sing")
    # Repeats and metres stand in every part, or in the first only.
    lead = max(parts.values(), key=len)
    for measures in parts.values():
        for own, other in zip(lead, measures):
            own.length = max(own.length, other.length)
            for name in ("meter", "key", "ending", "backward"):
                if getattr(own, name) is None:
                    setattr(own, name, getattr(other, name))
            for name in ("forward", "segno", "coda", "tocoda", "fine", "dacapo", "dalsegno"):
                setattr(own, name, getattr(own, name) or getattr(other, name))
    order = _played(lead)
    bars, starts = _bars(lead, order)
    result = {
        "title": title,
        "parts": [],
        "bars": bars,
        "tempos": [],
        "keys": [],
        "chords": [],
        "marks": [],
    }
    for number, (name, measures) in enumerate(parts.items()):
        label, program = names.get(name, ("", 0))
        staves, held = {}, {}
        for (index, turn), start in zip(order, starts):
            if index >= len(measures):
                continue
            measure = measures[index]
            if not number and lead[index].key:
                result["keys"].append((start, *lead[index].key))
            for kind in ("chords", "marks", "tempos"):
                result[kind] += [(start + at, what) for at, what in getattr(measure, kind)]
            for begin, end, pitch, staff, ties, verses in measure.notes:
                part = staves.setdefault((staff, pitch is None), {"notes": [], "words": []})
                begin, end = start + begin, start + end
                note = held.pop((staff, pitch), None) if "stop" in ties else None
                if note is not None and abs(note[1] - begin) < 1e-6:
                    note[1] = end
                else:
                    note = [begin, end, pitch if pitch is not None else 38, 80]
                    part["notes"].append(note)
                if "start" in ties:
                    held[staff, pitch] = note
                if verses:
                    part["words"].append((begin, verses.get(turn) or verses[min(verses)]))
        for (staff, drums), part in sorted(staves.items()):
            title = f"{label} {staff}".strip() if len(staves) > 1 and not drums else label
            part["notes"].sort()
            result["parts"].append({"name": title, "program": program, "drums": drums, "track": number, **part})
    for kind in ("tempos", "keys", "marks", "chords"):
        result[kind] = sorted(result[kind], key=lambda one: one[0])
    if not result["parts"]:
        raise ValueError("The file has no notes to sing")
    return result
