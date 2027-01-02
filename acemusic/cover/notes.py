"""A score for a cover out of a MIDI or MusicXML file, in place of one that is heard in a recording.

The music models have learned to follow scores as SheetSage2 writes the songs it hears, and a
score unlike those makes a worse song. So a file is written as they are, not as it is printed:

- a voice that is sung, with the names of the chords, and a voice for the melody an instrument
  plays where nobody sings; four bars in a line; a beat in four steps
- the sections of the song, each with its name, and one key for all of it
- chords of the few kinds they have, seldom more than one in a bar
"""

from bisect import bisect_right
import math
import re
import struct

import numpy as np

from .. import abcnotation, midi, musicxml
from .transpose import _spell

ENDINGS = (".mid", ".midi", ".kar", ".musicxml", ".mxl", ".xml")
MAX_BYTES = 16_000_000
LENGTHS = (48, 32, 24, 16, 12, 8, 6, 4, 3, 2, 1)
ACCIDENTALS = {-2: "__", -1: "_", 0: "=", 1: "^", 2: "^^"}

SUNG = re.compile(
    r"voc|voice|vox|sing|sung|人声|主唱|歌声|演唱|歌|ボーカル|ヴォーカル|보컬|노래|cant[oa]|stimme|chant", re.I
)
MELODY = re.compile(r"melod|lead|solo|sopran|主旋律|旋律|メロ|멜로디", re.I)
BEHIND = re.compile(
    r"bass|drum|perc|chord|pad|backing|back.?voc|harmon|choir|accomp|伴奏|和声|贝斯|鼓|ベース|コーラス|베이스|코러스",
    re.I,
)
BASS = re.compile(r"bass|drum|perc|贝斯|鼓|ベース|베이스", re.I)
SECTIONS = re.compile(
    r"^(?:pre|post)?[- ]?(?:intro|verse|chorus|bridge|outro|hook|solo|interlude|break|refrain)\b[\w ]*$", re.I
)
# The names sections have in the models' scores.
NAMES = (
    ("pre-chorus", re.compile(r"pre[- ]?(?:chorus|hook)|导歌|预副歌", re.I)),
    ("chorus", re.compile(r"chorus|hook|refrain|副歌|サビ|후렴", re.I)),
    ("verse", re.compile(r"verse|strophe|couplet|主歌|[AB]メロ|벌스", re.I)),
    ("intro", re.compile(r"intro|prelude|前奏|イントロ|인트로", re.I)),
    ("outro", re.compile(r"outro|coda|ending|尾奏|アウトロ|아웃트로", re.I)),
    ("bridge", re.compile(r"bridge|middle 8|桥段|ブリッジ|브리지", re.I)),
    ("interlude", re.compile(r"interlude|instrumental|solo|break|间奏|間奏|간주", re.I)),
)
INTERLUDE = 4  # bars without singing that are a section of their own
PHRASE = 4  # bars

# Steps of each chord above its root, and how clearly it has to be heard: the models' scores have
# mostly triads and sevenths, and no others but these.
CHORDS = {
    "": ((0, 4, 7), 0),
    "m": ((0, 3, 7), 0),
    "m7": ((0, 3, 7, 10), 0.1),
    "maj7": ((0, 4, 7, 11), 0.12),
    "7": ((0, 4, 7, 10), 0.14),
    "7sus4": ((0, 5, 7, 10), 0.2),
    "m7b5": ((0, 3, 6, 10), 0.3),
}
# What a chord a file names is called, when the models do not know its own name.
USUAL = {"aug": "", "6": "", "sus2": "", "dim": "m7b5", "dim7": "m7b5", "m6": "m", "m(maj7)": "m"}
# The chords under a melody that comes without any: the steps of the root above the major key's, the
# kind, and how readily each of them follows in the models' songs.
HARMONY = (
    (0, "", (3, 1, 1, 3, 3, 3)),
    (2, "m", (1, 2, 1, 1, 4, 2)),
    (4, "m", (0, 2, 1, 3, 0, 4)),
    (5, "", (3, 1, 1, 2, 3, 2)),
    (7, "", (4, 0, 1, 1, 2, 3)),
    (9, "m", (1, 2, 1, 4, 1, 3)),
)
# How much each step of a key is heard in it (Krumhansl and Kessler), major and minor.
HEARD = (
    np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]),
    np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]),
)


def is_notes(name: str) -> bool:
    """Whether a file name is one of a file with notes rather than sound."""
    return name.lower().endswith(ENDINGS)


def score(data: bytes, part: int | None = None) -> dict:
    """The score of a file, with what the page shows of it.

    ``{"title", "abc", "seconds", "lyrics", "parts": [{"name", "notes"}], "part"}``; ``part`` is
    the one that is sung, which a request may choose among ``parts``.
    """
    if len(data) > MAX_BYTES:
        raise ValueError("The file must be smaller than 16 MB")
    start = data.find(b"MThd", 0, 64)
    try:
        if start >= 0:
            sheet = _midi(data[start:])
        elif data[:2] == b"PK" or b"<" in data[:200]:
            sheet = musicxml.read_beats(data)
        else:
            raise ValueError("Choose a MIDI or MusicXML file")
    except (IndexError, OverflowError, UnicodeError, struct.error) as error:
        raise ValueError("The file is damaged") from error
    pitched = [one for one in sheet["parts"] if not one["drums"] and one["notes"]]
    if not pitched:
        raise ValueError("The file has no notes to sing")
    if part is None:
        part = _singer(pitched)
    elif not 0 <= part < len(pitched):
        raise ValueError(f"The file has {len(pitched)} tracks with notes")
    abc, seconds = _write(sheet, pitched, part)
    return {
        "title": sheet.get("title", ""),
        "abc": abc,
        "seconds": round(seconds, 2),
        "lyrics": _lyrics(pitched[part], sheet["marks"]),
        "parts": [{"name": one["name"], "notes": len(one["notes"])} for one in pitched],
        "part": part,
    }


def as_heard(abc: str) -> str:
    """A score somebody wrote, as the models know scores. One that has their two voices is theirs,
    or was made from one, and stays as it is; so does one that cannot be read."""
    if re.search(r"(?m)^V:\s*(?:Vocal|Ins)\b", abc):
        return abc
    try:
        sheet = abcnotation.read_beats(abc)
    except ValueError:
        return abc
    pitched = [one for one in sheet["parts"] if not one["drums"] and one["notes"]]
    if not pitched:
        return abc
    written, _ = _write(sheet, pitched, _singer(pitched))
    # Without a tempo of its own it takes the one the song is planned with.
    return written if sheet["tempos"] else re.sub(r"(?m)^Q:.*\n", "", written, count=1)


# --- what a MIDI file leaves open ------------------------------------------------------------


def _midi(data: bytes) -> dict:
    sheet = midi.read_beats(data)
    sheet["parts"] = [{**part, "words": []} for part in sheet["parts"]]
    _give_words(sheet)
    if not sheet["meters"] and len(sheet["tempos"]) <= 2:
        _find_beats(sheet)
    end = max((note[1] for part in sheet["parts"] for note in part["notes"]), default=0.0)
    meters = [(0.0, 4, 4), *(one for one in sheet["meters"] if one[1] and one[2] <= 32)]
    bars, at, index = [], 0.0, 0
    while at < end - 1e-6:
        while index + 1 < len(meters) and meters[index + 1][0] <= at + 1e-6:
            index += 1
        _, beats, unit = meters[index]
        bars.append((at, beats, unit))
        at += beats * 4 / unit
    sheet["bars"] = bars
    # A key signature says which notes a key has, and many files leave C in it: see `_keys`.
    sheet["keys"] = [(at, fifths, "minor" if minor else None) for at, fifths, minor in sheet["keys"]]
    sheet["chords"] = []
    return sheet


def _text(raw: list[bytes]) -> list[str]:
    """Words of a file that does not say how they are written."""
    joined = b"".join(raw)
    high = sum(byte > 127 for byte in joined)
    for name in ("utf-8", *(("shift_jis", "gb18030") if high * 4 > len(joined) else ()), "latin-1"):
        try:
            words = [one.decode(name) for one in raw]
        except UnicodeDecodeError:
            continue
        # Chinese often reads as Japanese too, then without any kana.
        if name != "shift_jis" or re.search("[\u3041-\u30fa]", "".join(words)):
            return words
    return [""] * len(raw)


def _give_words(sheet):
    """The words of each track go to the part whose notes they stand at; a karaoke file has a
    track of its own for them."""
    for index, texts in enumerate(sheet["texts"]):
        for kind in (0x05, 0x01):
            own = [(at, text) for at, one, text in texts if one == kind and not text.startswith(b"@")]
            if len({at for at, _ in own}) >= 4:
                break
        else:
            continue
        times = [at for at, _ in own]
        words = list(zip(times, _text([text for _, text in own])))

        def fits(part):
            begun = np.array([note[0] for note in part["notes"]])
            near = np.searchsorted(begun, times).clip(1, max(1, len(begun) - 1))
            off = np.minimum(abs(begun[near - 1] - times), abs(begun[near % len(begun)] - times))
            return (off < 0.13).mean() + (0.2 if part["track"] == index else 0) - 0.1 * abs(len(begun) / len(times) - 1)

        pitched = [part for part in sheet["parts"] if not part["drums"]]
        if pitched:
            best = max(pitched, key=fits)
            if fits(best) > 0.5 and len(words) > len(best["words"]):
                best["words"] = words


def _off(times, step):
    """How far from a grid times are, from 0 to 0.5 steps; 0.25 for times that know nothing of it."""
    return float(np.abs((times / step + 0.5) % 1 - 0.5).mean())


def _downbeat(notes) -> int:
    """Which of every four beats begins a bar: the one where the chords change, and the long and
    low notes begin."""
    last = math.ceil(max(end for _, end, _ in notes)) + 4
    heard, begun = np.zeros((last, 12)), np.zeros(4)
    for begin, end, pitch in notes:
        for beat in range(max(0, int(begin)), math.ceil(end)):
            heard[beat, pitch % 12] += max(0.0, min(end, beat + 1) - max(begin, beat))
        if abs(begin - round(begin)) < 0.15:
            begun[round(begin) % 4] += min(end - begin, 4) * (2 if pitch < 52 else 1)
    pairs = heard[:-1] + heard[1:]
    pairs /= np.linalg.norm(pairs, axis=1, keepdims=True) + 1e-9
    changes = 1 - (pairs[2:] * pairs[:-2]).sum(1)
    changed = np.array([changes[beat::4].mean() if len(changes) > beat else 0 for beat in range(4)])
    return int((np.roll(changed, 2) / (changed.sum() + 1e-9) + begun / (begun.sum() + 1e-9) / 2).argmax())


def _find_beats(sheet):
    """Lay the beats of a file that holds seconds only, as a transcription writes it: every note
    at its time, and a tempo that means nothing."""
    bpm = sheet["tempos"][-1][1]
    begun = np.array(sorted({note[0] for part in sheet["parts"] for note in part["notes"]})) * 60 / bpm
    if len(begun) < 32 or _off(begun * bpm / 60, 0.25) < 0.12:
        return
    begun -= begun[0]
    # A wide search in the first part, then finer ones over more and more of the song.
    span, width, tempos = 12.0, 0.25, np.arange(70, 160, 0.1)
    while True:
        heard = begun[begun <= span]
        phases = np.arange(0, 1, 1 / 24)

        def cost(tempo):
            beats = heard[:, None] * tempo / 60 + phases
            # Most notes begin on a beat or its half, which tells a tempo from its neighbours.
            near = [np.abs((beats * parts + 0.5) % 1 - 0.5).mean(0) for parts in (4, 2, 1)]
            return near[0] + near[1] / 2 + near[2] / 4

        costs = np.array([cost(tempo) for tempo in tempos])
        best, phase = np.unravel_index(costs.argmin(), costs.shape)
        tempo, phase = float(tempos[best]), float(phases[phase])
        if span >= begun[-1]:
            break
        width, span = width / 2, span * 2
        tempos = np.arange(tempo - width, tempo + width, width / 40)
    if _off(begun * tempo / 60 + phase, 0.25) > 0.16:
        return
    first = min(note[0] for part in sheet["parts"] for note in part["notes"])
    factor = tempo / bpm

    def moved(at):
        return (at - first) * factor + phase

    notes = [note for part in sheet["parts"] if not part["drums"] for note in part["notes"]]
    for part in sheet["parts"]:
        part["notes"] = [[moved(begin), moved(end), *rest] for begin, end, *rest in part["notes"]]
        part["words"] = [(moved(at), word) for at, word in part["words"]]
    sheet["marks"] = [(moved(at), text) for at, text in sheet["marks"]]
    later = (4 - _downbeat([(moved(begin), moved(end), pitch) for begin, end, pitch, *_ in notes])) % 4
    for part in sheet["parts"]:
        part["notes"] = [[begin + later, end + later, *rest] for begin, end, *rest in part["notes"]]
        part["words"] = [(at + later, word) for at, word in part["words"]]
    sheet["marks"] = [(at + later, text) for at, text in sheet["marks"]]
    sheet["tempos"] = [(0.0, tempo)]


# --- the parts -------------------------------------------------------------------------------


def _together(part) -> float:
    """How much of a part's time more than one note sounds, short overlaps of a melody left out."""
    shared = total = 0.0
    last = -math.inf
    for begin, end, *_ in part["notes"]:
        total += end - begin
        if last - begin > 0.2:
            shared += min(last, end) - begin
        last = max(last, end)
    return shared / total if total else 0.0


def _bass(part) -> bool:
    return part["program"] // 8 == 4 or bool(BASS.search(part["name"]))


def _sung(part) -> float:
    """How much a part looks like the one that is sung."""
    name, pitches = part["name"], sorted(note[2] for note in part["notes"])
    middle = pitches[len(pitches) // 2]
    return (
        (5 if len(part["words"]) > 0.3 * len(pitches) else 0)
        + (6 if SUNG.search(name) else 0)
        + (3 if MELODY.search(name) else 0)
        - (5 if BEHIND.search(name) else 0)
        + (2 if part["program"] in midi.VOICE_PROGRAMS else 0)
        + 2 * (1 - _together(part))
        + (1.5 if 55 <= middle <= 81 else 0)
        - (2 if part["program"] // 8 == 4 else 0)  # a bass
        + min(1, len(pitches) / 100)
    )


def _singer(parts) -> int:
    """Which part is sung."""
    return max(range(len(parts)), key=lambda index: (_sung(parts[index]), -index))


def _line(part, edges) -> np.ndarray:
    """One melody of a part, as the pitch in every step of the grid: 0 for a rest, 2 × pitch + 1
    where a note begins and 2 × pitch where it goes on. Of a chord, the highest note."""
    line = np.zeros(len(edges) - 1, dtype=np.int32)
    middles = (edges[:-1] + edges[1:]) / 2
    chords = _together(part) > 0.15
    for begin, end, pitch, *_ in sorted(part["notes"], key=lambda note: (note[0], -note[2])):
        first = int(np.searchsorted(middles, begin))
        last = max(first + 1, int(np.searchsorted(middles, end)))
        if first >= len(line):
            continue
        sounding = line[first] // 2
        if sounding > pitch and (line[first] % 2 or chords):
            continue
        line[first:] = 0
        line[first:last] = 2 * pitch
        line[first] += 1
    return line


def _between(vocal, others, edges, places) -> np.ndarray:
    """The melody of an instrument where nobody sings."""
    line = np.zeros_like(vocal)
    able = []
    for part in others:
        if _bass(part):
            continue
        melody = _line(part, edges)
        played = melody[melody > 0] // 2
        if len(played) and np.median(played) >= 55:
            able.append((_together(part) < 0.3 and not BEHIND.search(part["name"]), _sung(part), len(able), melody))
    if not able:
        return line
    alone, *_, melody = max(able, key=lambda one: one[:3])
    begins = [*np.flatnonzero(melody % 2), len(melody)]
    if alone:
        # Whole notes, and only those that begin and end where nobody sings.
        for begin, after in zip(begins, begins[1:]):
            if not vocal[begin:after][melody[begin:after] > 0].any():
                line[begin:after] = melody[begin:after]
        return line
    # What lies highest in an accompaniment is a melody where it has the song to itself.
    for begin, end in zip(places, places[1:]):
        if vocal[begin:end].any():
            continue
        line[begin:end] = melody[begin:end]
        line[begin] |= bool(line[begin])
    return line


# --- key and chords --------------------------------------------------------------------------


def _name(position: int) -> str:
    """The note this many fifths above C."""
    accidental = (position + 1) // 7
    return "FCGDAEB"[(position + 1) % 7] + ("#" * accidental if accidental > 0 else "b" * -accidental)


def _near(pitch: int, first: int) -> int:
    """The note of a pitch, in fifths, among the twelve that begin with ``first``."""
    return first + (pitch * 7 - first) % 12


def _key(sheet, weights, first, last) -> tuple[int, bool]:
    """The sharps (flats below 0) of the key the song has most of the time, and whether it is minor."""

    def fit(fifths, minor):
        tonic = (fifths * 7 + (9 if minor else 0)) % 12
        return float(np.corrcoef(np.roll(HEARD[minor], tonic), weights)[0, 1]) if weights.any() else 0.0

    found = max(((fifths, minor) for fifths in range(-5, 7) for minor in (False, True)), key=lambda key: fit(*key))
    lasts = {}
    for (at, fifths, mode), after in zip(sheet["keys"], [*(key[0] for key in sheet["keys"][1:]), last]):
        fifths = max(-7, min(7, fifths))
        minor = mode == "minor" or (mode is None and fit(fifths, True) > fit(fifths, False))
        lasts[fifths, minor] = lasts.get((fifths, minor), 0) + max(0, min(after, last) - max(at, first))
    key = max(lasts, key=lasts.get) if lasts else found
    # Many MIDI files leave C in place, whatever their notes are.
    if len(lasts) == 1 and key == (0, False) and sheet["keys"][0][2] is None and fit(*key) < fit(*found) - 0.1:
        key = found
    # Of two names for the same key, the one the models use: F# major and D# minor, D flat and B flat minor.
    fifths, minor = key
    fifths += 12 if fifths < -5 else -12 if fifths > 6 else 0
    return fifths, minor


def _heard_chords(parts, bars):
    """The chord of every bar, or of its halves where they clearly differ, from the notes that
    accompany; None where there is none."""
    # A melody says less of the chord than what accompanies it, and nothing of the bass.
    chords = [part for part in parts if _together(part) > 0.3 or _bass(part)]
    notes = np.array(
        [(*note[:3], 1 if part in chords or not chords else 0.2) for part in parts for note in part["notes"]],
        dtype=float,
    ).reshape(-1, 4)
    if not len(notes):
        return []
    notes = notes[notes[:, 0].argsort()]
    longest = float((notes[:, 1] - notes[:, 0]).max())

    def heard(begin, end):
        """How much of each note sounds, and the note in the bass. None for silence, no weights for
        a single note, which is no chord of its own."""
        near = notes[np.searchsorted(notes[:, 0], begin - longest) : np.searchsorted(notes[:, 0], end)]
        lasts = np.minimum(near[:, 1], end) - np.maximum(near[:, 0], begin)
        near, lasts = near[lasts > 0], lasts[lasts > 0]
        if not len(near):
            return None
        weights = np.bincount(near[:, 2].astype(int) % 12, lasts * near[:, 3], 12)
        if (weights > 0.1 * weights.sum()).sum() < 2:
            return None, None
        # Chords that lie high have no bass of their own.
        near, lasts = near[near[:, 3] == 1], lasts[near[:, 3] == 1]
        lowest = near[:, 2].min() if len(near) else 99
        low = near[:, 2] < lowest + 7
        bass = np.bincount(near[low, 2].astype(int) % 12, lasts[low], 12)
        held = lowest < 52 and bass.max() > 0.8 * bass.sum()
        return weights / weights.sum(), int(bass.argmax()) if held else None

    def fit(chord, sound):
        (root, name), (weights, bass) = chord, sound
        steps, rare = CHORDS[name]
        inside = weights[[(root + step) % 12 for step in steps]]
        return 2 * inside.sum() - 0.25 * (inside < 0.04).sum() - rare + 0.25 * (root == bass)

    def best(sound):
        return max(((root, name) for root in range(12) for name in CHORDS), key=lambda chord: fit(chord, sound))

    found, last = [], None
    for start, beats, unit in bars:
        whole = beats * 4 / unit
        spans = [(start, start + whole)]
        sound = heard(*spans[0])
        if sound and sound[0] is not None:
            chord, most = best(sound), 0.2
            # Most bars have one chord. Two are named where the second clearly begins on a beat.
            for beat in range(1, math.ceil(whole)):
                parts_of = [(start, start + beat), (start + beat, start + whole)]
                sounds = [heard(*one) for one in parts_of]
                if any(one is None or one[0] is None for one in sounds):
                    continue
                chords = [best(one) for one in sounds]
                shares = beat / whole, 1 - beat / whole
                gain = sum((fit(one, two) - fit(chord, two)) * share for one, two, share in zip(chords, sounds, shares))
                if chords[0] != chords[1] and gain > most:
                    spans, most = parts_of, gain
        for span in spans:
            sound = heard(*span)
            if sound is None:
                last = None
            elif sound[0] is not None:
                chord = best(sound)
                if last and fit(last[:2], sound) > fit(chord, sound) - 0.12:
                    chord = last[:2]
                tones = [(chord[0] + step) % 12 for step in CHORDS[chord[1]][0][1:]]
                last = (*chord, sound[1] if sound[1] in tones else None)
            found.append((span[0], last))
    return found


def _harmony(part, bars, fifths, minor):
    """A chord for every bar of a melody that has none. A score without chords is far from any the
    models know."""
    tonic = fifths * 7 % 12
    ways = [(0.0, [])] * len(HARMONY)
    follows = np.array([row for *_, row in HARMONY], dtype=float)
    follows = np.log(follows / follows.sum(1, keepdims=True) + 0.02)
    for start, beats, unit in bars:
        weights, end = np.zeros(12), start + beats * 4 / unit
        for begin, until, pitch, *_ in part["notes"]:
            lasts = min(until, end) - max(begin, start)
            if lasts > 0:
                weights[(pitch - tonic) % 12] += lasts * (1.5 if begin <= start + 1e-6 else 1)
        before, ways = ways, []
        for index, (root, name, _) in enumerate(HARMONY):
            fit = sum(weights[(root + step) % 12] for step in CHORDS[name][0]) + (root == (9 if minor else 0)) / 2
            last = max(range(len(HARMONY)), key=lambda one: before[one][0] + follows[one, index])
            ways.append((before[last][0] + follows[last, index] + fit, [*before[last][1], index]))
    chosen = max(ways, key=lambda way: way[0])[1]
    return [(bar[0], ((HARMONY[one][0] + tonic) % 12, HARMONY[one][1], None)) for bar, one in zip(bars, chosen)]


# --- sections --------------------------------------------------------------------------------


def _marked(sheet, bars) -> dict[int, str]:
    """The sections a file names, by the bar they begin with."""
    marks = {}
    for at, text in sheet["marks"]:
        name = next((name for name, words in NAMES if len(text) < 40 and words.search(text)), None)
        if name:
            marks[max(0, bisect_right([bar[0] for bar in bars], at + 0.01) - 1)] = name
    return marks


def _sections(vocal, places) -> dict[int, str]:
    """The sections of a song that names none, by the bar they begin with.

    What is before, between and after the singing has names of its own. A chorus lies higher than a
    verse, by three semitones in the middle of the models' songs, and both last eight bars or a
    multiple of it. That names two of three bars as the models do, in 360 songs of theirs.
    """
    bars = [vocal[begin:end] for begin, end in zip(places, places[1:])]
    sung = [bool(bar.any()) for bar in bars]
    for index, bar in enumerate(bars):
        # The first notes of a phrase, before its first full bar, belong to what is before it.
        if sung[index] and not (index and sung[index - 1]) and index + 1 < len(bars) and sung[index + 1]:
            sung[index] = np.flatnonzero(bar)[0] < len(bar) / 2
    if not any(sung):
        return {0: "intro", **({2 * PHRASE: "interlude"} if len(bars) > 3 * PHRASE else {})}
    begin, end = sung.index(True), len(sung) - sung[::-1].index(True)
    marks, phrases, at = {0: "intro"} if begin else {}, [], begin
    while at < end:
        # A pause shorter than a section belongs to the singing around it.
        after = at
        while after < end and any(sung[after : after + INTERLUDE]):
            after += 1
        cuts = list(range(at, after, PHRASE))
        if len(cuts) > 1 and after - cuts[-1] < PHRASE / 2:
            cuts.pop()
        phrases += [(first, last, index) for index, (first, last) in enumerate(zip(cuts, [*cuts[1:], after]))]
        if after < end:
            marks[after] = "interlude"
        at = after
        while at < end and not sung[at]:
            at += 1

    heights = []
    for first, last, _ in phrases:
        notes = vocal[places[first] : places[last]]
        heights.append(notes[notes > 0].mean() / 2)
    middle = (min(heights) + max(heights)) / 2 - 1
    # The best way through the phrases, where a change costs as much as some semitones. It begins
    # with a verse, as nearly every song of the models.
    ways = {"verse": (0.0, ["verse"]), "chorus": (-math.inf, [])}
    for height, (_, _, index) in zip(heights[1:], phrases[1:]):
        cost = 0 if not index else 2 if index % 2 == 0 else 6
        ways = {
            name: max(
                (score - cost * (other != name) + (height - middle) * (1 if name == "chorus" else -1), [*way, name])
                for other, (score, way) in ways.items()
            )
            for name in ways
        }
    for (first, *_), name in zip(phrases, max(ways.values())[1]):
        marks[first] = name
    if len(bars) - end > 1:
        marks[end] = "outro"
    return marks


# --- writing ---------------------------------------------------------------------------------


def _lasts(name: str, steps: int, tie: bool) -> str:
    """A note or rest of a length, in the lengths a score has, tied together."""
    parts = []
    while steps:
        part = next(length for length in LENGTHS if length <= steps)
        parts.append(name + (str(part) if part > 1 else ""))
        steps -= part
    return ("-" if name != "z" else "").join(parts) + ("-" if tie else "")


def _bar(line, first, last, each, fifths, chords) -> str:
    """One bar of a voice. ``each`` is how many units of length a step has."""
    text, altered = [], {}
    signature = {
        name[0]: (len(name) - 1) * (1 if fifths > 0 else -1) for name in map(_name, range(fifths - 1, fifths + 6))
    }
    at = first
    while at < last:
        end = at + 1
        while end < last and end not in chords and (line[end] == line[at] // 2 * 2 if line[at] else not line[end]):
            end += 1
        name = "z"
        if line[at]:
            pitch = int(line[at]) // 2
            written = _name(_near(pitch % 12, fifths - 2))
            letter, sharps = written[0], written.count("#") - written.count("b")
            height = (pitch - 60 - sharps) // 12
            # An accidental holds for its bar. Readers differ on whether it holds in every octave,
            # so it is written wherever one of them would read another note.
            holds = {altered.get(letter, signature[letter]), altered.get((letter, height), signature[letter])}
            name = (ACCIDENTALS[sharps] if holds != {sharps} else "") + _spell(letter, height)
            altered[letter] = altered[letter, height] = sharps
        tie = bool(line[at]) and end < len(line) and line[end] == line[at] // 2 * 2
        text.append((f'"{chords[at]}"' if chords.get(at) else "") + _lasts(name, (end - at) * each, tie))
        at = end
    return "".join(text)


def _voice(bars: list[str]) -> str:
    """Bars of a voice in one line, the silent ones counted."""
    text, silent = "", 0
    for bar in [*bars, None]:
        if bar is not None and re.fullmatch(r"(?:z\d*)+", bar):
            silent += 1
            continue
        if silent:
            text += f"Z{silent if silent > 1 else ''}|"
            silent = 0
        if bar is not None:
            text += bar + "|"
    return text


def _write(sheet, pitched, chosen) -> tuple[str, float]:
    """The score in ABC, and how many seconds it plays."""
    sung = pitched[chosen]
    others = [part for index, part in enumerate(pitched) if index != chosen]
    # Silent bars before the first note and after the last are not part of the song.
    first = min(note[0] for part in pitched for note in part["notes"])
    final = max(note[1] for part in pitched for note in part["notes"])
    bars = [bar for bar in sheet["bars"] if bar[0] + bar[1] * 4 / bar[2] > first + 1e-3 and bar[0] < final - 1e-3]

    # A beat has four steps; eight where the melody has notes between them.
    begun = np.array([note[0] for note in sung["notes"]])
    between = np.abs(begun * 4 % 1 - 0.5) < 0.15
    fine = 2 if between.mean() > 0.08 else 1
    edges, places, unit_of = [], [], []
    for start, beats, unit in bars:
        split = 4 * (fine if unit == 4 else 1)
        places.append(len(edges))
        unit_of.append(unit * split)
        edges += [start + step * 4 / unit / split for step in range(beats * split)]
    places.append(len(edges))
    edges = np.array([*edges, bars[-1][0] + bars[-1][1] * 4 / bars[-1][2]])
    length = math.lcm(*unit_of)

    vocal = _line(sung, edges)
    instrument = _between(vocal, others, edges, places)

    weights = np.zeros(12)
    for part in pitched:
        for begin, end, pitch, *_ in part["notes"]:
            weights[pitch % 12] += end - begin
    fifths, minor = _key(sheet, weights, first, final)
    window = max(-6, min(6, fifths)) - (3 if minor else 5)

    named, accompany = {}, others + ([sung] if _together(sung) > 0.15 else [])
    found = sheet["chords"] or _heard_chords(accompany, bars)
    if not any(chord for _, chord in found):
        found = _harmony(sung, bars, fifths, minor)
    for at, chord in found:
        step = int(np.searchsorted((edges[:-1] + edges[1:]) / 2, at))
        if step < len(vocal):
            named[step] = chord
    chords, current = {}, None
    for bar, place in enumerate(places[:-1]):
        # A bar names its chord again, as SheetSage2 writes it.
        steps = {place, *(step for step in named if place <= step < places[bar + 1])}
        for step in sorted(steps):
            chord = named.get(step, current)
            if step != place and chord == current:
                continue
            current = chord
            if isinstance(chord, str):
                root, kind, bass = re.fullmatch(r"([A-G][#b]*)([^/]*)(/.*)?", chord).groups()
                chord = root + USUAL.get(kind, kind) + (bass or "")
            elif chord:
                root, name, bass = chord
                chord = (
                    _name(_near(root, window)) + name + (f"/{_name(_near(bass, window))}" if bass is not None else "")
                )
            chords[step] = chord

    tempo = _tempo(sheet["tempos"], first, final)
    marks = _marked(sheet, bars)
    if len(set(marks.values())) < 2:
        marks = _sections(vocal, places)
    marks.setdefault(0, "verse" if vocal[: places[1]].any() else "intro")
    # A name holds until another: the models do not write it twice in a row.
    marks = {
        bar: name
        for bar, name in marks.items()
        if name != next((marks[one] for one in sorted(marks, reverse=True) if one < bar), None)
    }

    lines = [
        "X:1",
        "T:",
        f"M:{bars[0][1]}/{bars[0][2]}",
        f"L:1/{length}",
        f"Q:1/4={tempo:g}",
        'V: Vocal clef=treble name="Vocal Melody" snm="Vocal"',
        'V: Ins clef=treble name="Ins Melody" snm="Inst."',
        f"K:{_name(fifths + (3 if minor else 0))}{'m' if minor else ''}",
    ]
    group = 0
    while group < len(bars):
        end = group + 1
        while end < min(len(bars), group + 4) and end not in marks:
            if bars[end][1:] != bars[group][1:]:
                break
            end += 1
        if group in marks:
            lines.append(f"% {marks[group]}")
        for name, line, shown in (("Vocal", vocal, chords), ("Ins", instrument, {})):
            lines.append(f"V: {name}")
            if group and bars[group][1:] != bars[group - 1][1:]:
                lines.append(f"M:{bars[group][1]}/{bars[group][2]}")
            written = [
                _bar(line, places[bar], places[bar + 1], length // unit_of[bar], fifths, shown)
                for bar in range(group, end)
            ]
            lines.append(_voice(written))
        group = end
    quarters = sum(beats * 4 / unit for _, beats, unit in bars)
    return "\n".join(lines) + "\n", quarters * 60 / tempo


def _tempo(tempos, first, last) -> float:
    """The tempo the song has most of the time; one the performance sways around counts as one."""
    tempos = [one for one in tempos if 10 <= one[1] <= 400] or [(0.0, 120.0)]
    spans = []
    for (at, bpm), (until, _) in zip(tempos, [*tempos[1:], (math.inf, 0)]):
        lasts = min(until, last) - max(at, first)
        if lasts > 0:
            spans.append((bpm, lasts / bpm))
    spans.sort()
    half, heard = sum(lasts for _, lasts in spans) / 2, 0.0
    for bpm, lasts in spans:
        heard += lasts
        if heard >= half:
            return float(np.clip(round(bpm), 30, 300))
    return 120.0


# --- lyrics ----------------------------------------------------------------------------------

_BROAD = "\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff"


def _lyrics(part, marks) -> str:
    """The words of a part in lines: where the file ends them, else where the singer rests."""
    words = part["words"]
    if not words:
        return ""
    written = any(re.search(r"[\r\n]|^[/\\]", text) for _, text in words)
    spaced = written or any(text != text.strip() for _, text in words)
    ends = sorted((note[0], note[1]) for note in part["notes"])
    begins = [begin for begin, _ in ends]
    sections = [(at, text) for at, text in marks if SECTIONS.match(text)]
    lines, line, silent = [], "", 0.0
    for at, text in sorted(words, key=lambda word: word[0]):
        before = bisect_right(begins, at - 0.05) - 1
        rest = at - ends[before][1] if before >= 0 else 0.0
        fresh = not line or line[-1].isspace() or re.search(f"[{_BROAD}]$", line)
        broken = text[:1] in "/\\" and bool(text)
        phrase = fresh and (rest >= 1 or (re.search(r"[.,;:!?，。；！？、]\s*$", line) and len(line) > 12))
        if broken or (line and not written and phrase):
            lines.append(line)
            line = ""
            silent = rest
            if text[:1] == "\\" or silent >= 8:
                lines.append("")
        while sections and sections[0][0] <= at + 0.05:
            lines += [line] if line else []
            line = ""
            lines += ["", f"[{sections.pop(0)[1].title()}]"]
        text = text.lstrip("/\\") if broken else text
        if not spaced:
            text += "" if text.endswith("-") or re.search(f"[{_BROAD}]$", text) else " "
        line += re.sub(r"-\s*$", "", text)
        if re.search(r"[\r\n]", line):
            *whole, line = re.split(r"\r\n?|\n", line)
            lines += whole
    lines.append(line)
    joined = re.sub(
        f"(?<=[{_BROAD}]) +(?=[{_BROAD}])", "", "\n".join(re.sub(r"\s+", " ", one).strip() for one in lines)
    )
    return re.sub(r"\n{3,}", "\n\n", joined).strip()
