"""Read the notes of a Standard MIDI File: what transcription models write, for the piano roll.

Times follow the file's tempo map and come out in seconds. Each MIDI track and channel
becomes one part, named after its track name or General MIDI program; channel 10 is drums.
"""

import struct

PROGRAMS = (
    "Piano", "Chromatic percussion", "Organ", "Guitar", "Bass", "Strings", "Ensemble", "Brass",
    "Reed", "Pipe", "Synth lead", "Synth pad", "Synth effects", "Ethnic", "Percussive", "Sound effects",
)
MAX_EVENTS = 2_000_000


def _number(data, offset):
    """A variable-length quantity and the offset after it."""
    value = 0
    for _ in range(4):
        byte = data[offset]
        offset += 1
        value = (value << 7) | (byte & 0x7F)
        if not byte & 0x80:
            return value, offset
    raise ValueError("Invalid MIDI variable-length number")


def _chunks(data):
    offset = 0
    while offset + 8 <= len(data):
        kind, size = struct.unpack(">4sI", data[offset : offset + 8])
        yield kind, data[offset + 8 : offset + 8 + size]
        offset += 8 + size


def _parse(data):
    """The tracks of a file as (name, events, texts), and what it says of time and key, in ticks."""
    chunks = list(_chunks(bytes(data)))
    if not chunks or chunks[0][0] != b"MThd" or len(chunks[0][1]) < 6:
        raise ValueError("Not a Standard MIDI File")
    _, count, division = struct.unpack(">HHH", chunks[0][1][:6])
    if division & 0x8000:
        raise ValueError("SMPTE-timed MIDI files are not supported")
    tracks = []
    said = {"count": count, "division": division, "tempos": [(0, 500000)], "meters": [], "keys": [], "marks": []}
    events = 0
    for kind, body in chunks[1:]:
        if kind != b"MTrk":
            continue
        tick, offset, status, name, items, texts = 0, 0, 0, "", [], []
        while offset < len(body):
            delta, offset = _number(body, offset)
            tick += delta
            events += 1
            if events > MAX_EVENTS:
                raise ValueError("MIDI file has too many events")
            byte = body[offset]
            if byte & 0x80:
                status, offset = byte, offset + 1
            elif not status:
                raise ValueError("MIDI running status without a status byte")
            if status == 0xFF:
                meta = body[offset]
                length, offset = _number(body, offset + 1)
                payload = body[offset : offset + length]
                offset += length
                if meta == 0x51 and length == 3:
                    said["tempos"].append((tick, int.from_bytes(payload, "big")))
                elif meta == 0x58 and length >= 2:
                    said["meters"].append((tick, payload[0], 1 << payload[1]))
                elif meta == 0x59 and length == 2:
                    said["keys"].append((tick, *struct.unpack("bb", payload)))
                elif meta == 0x06:
                    said["marks"].append((tick, payload.decode("utf-8", "replace").strip()))
                elif meta in (0x01, 0x05):
                    texts.append((tick, meta, payload))
                elif meta == 0x03 and not name:
                    name = payload.decode("utf-8", "replace").strip()[:64]
                elif meta == 0x2F:
                    break
                status = 0
            elif status in (0xF0, 0xF7):
                length, offset = _number(body, offset)
                offset += length
                status = 0
            else:
                high, channel = status & 0xF0, status & 0x0F
                size = 1 if high in (0xC0, 0xD0) else 2
                values = body[offset : offset + size]
                offset += size
                items.append((tick, high, channel, *values))
        tracks.append((name, items, texts))
    # Keep changes at the same tick in file order, after the default at tick zero.
    for changes in ("tempos", "meters", "keys", "marks"):
        said[changes].sort(key=lambda change: change[0])
    return tracks, said


def _seconds(said):
    """A tick's time. Walks the tempo map; files from transcription models carry one or a few tempos."""

    def seconds(tick):
        total, last, tempo = 0.0, 0, 500000
        for at, value in said["tempos"]:
            if at >= tick:
                break
            total += (at - last) * tempo / said["division"] / 1e6
            last, tempo = at, value
        return total + (tick - last) * tempo / said["division"] / 1e6

    return seconds


def _parts(tracks, when, limit):
    """The notes of every track and channel, with their times from `when` of a tick."""
    parts = {}
    for index, (name, items, _) in enumerate(tracks):
        programs, sounding = {}, {}
        for tick, high, channel, *values in items:
            if high == 0xC0:
                programs[channel] = values[0]
                continue
            if high not in (0x80, 0x90) or len(values) < 2:
                continue
            pitch, velocity = values
            key = (channel, pitch)
            if high == 0x90 and velocity:
                sounding.setdefault(key, []).append((tick, velocity))
            elif sounding.get(key):
                begin, loudness = sounding[key].pop(0)
                part = parts.setdefault((index, channel), {"name": name, "channel": channel, "programs": programs, "notes": []})
                if len(part["notes"]) < limit:
                    part["notes"].append([round(when(begin), 4), round(when(tick), 4), pitch, loudness])
    result = []
    for (index, channel), part in sorted(parts.items()):
        drums = channel == 9
        program = part["programs"].get(channel, 0)
        label = part["name"] or ("Drums" if drums else PROGRAMS[program // 8])
        notes = sorted(n for n in part["notes"] if n[1] > n[0])
        if notes:
            result.append({"name": label, "program": program, "drums": drums, "notes": notes, "track": index})
    return result


def read(data, limit=200_000):
    """{"parts": [{"name", "program", "drums", "notes": [[start, end, pitch, velocity], ...]}], "duration"}."""
    tracks, said = _parse(data)
    result = _parts(tracks, _seconds(said), limit)
    for part in result:
        del part["track"]
    duration = max((n[1] for part in result for n in part["notes"]), default=0.0)
    return {"parts": result, "duration": round(duration, 4), "tracks": said["count"]}


def read_beats(data, limit=200_000):
    """The same file as a score: every time in quarter notes, with its tempos (quarter notes per
    minute), metres, keys (sharps or flats, minor) and marks, and the texts written in each track."""
    tracks, said = _parse(data)

    def quarters(tick):
        return tick / said["division"]

    return {
        "parts": _parts(tracks, quarters, limit),
        "tempos": [(quarters(tick), 60e6 / max(tempo, 1)) for tick, tempo in said["tempos"]],
        "texts": [[(quarters(tick), kind, text) for tick, kind, text in texts] for _, _, texts in tracks],
        **{name: [(quarters(tick), *rest) for tick, *rest in said[name]] for name in ("meters", "keys", "marks")},
    }


def _vlq(value):
    out = [value & 0x7F]
    value >>= 7
    while value:
        out.append(0x80 | (value & 0x7F))
        value >>= 7
    return bytes(reversed(out))


def write(parts, tempo=120.0, division=480):
    """A Standard MIDI File (type 1) from parts as `read` returns them, one track each."""
    ticks = division * tempo / 60.0
    tracks = [b"\x00\xff\x51\x03" + int(60e6 / tempo).to_bytes(3, "big") + b"\x00\xff\x2f\x00"]
    melodic = 0
    for part in parts[:16]:
        if part.get("drums"):
            channel = 9
        else:
            channel = melodic if melodic < 9 else melodic + 1
            melodic += 1
        events = []
        for start, end, pitch, *rest in part["notes"]:
            velocity = int(rest[0]) if rest else 100
            events.append((round(start * ticks), 1, 0x90 | channel, pitch, max(1, min(127, velocity))))
            events.append((round(end * ticks), 0, 0x80 | channel, pitch, 0))
        events.sort()
        name = part.get("name", "").encode("utf-8")[:64]
        body = bytearray(b"\x00\xff\x03" + _vlq(len(name)) + name)
        body += bytes([0, 0xC0 | channel, int(part.get("program", 0)) & 0x7F])
        last = 0
        for tick, _, status, pitch, velocity in events:
            body += _vlq(tick - last) + bytes([status, pitch & 0x7F, velocity])
            last = tick
        body += b"\x00\xff\x2f\x00"
        tracks.append(bytes(body))
    header = b"MThd" + struct.pack(">IHHH", 6, 1, len(tracks), division)
    return header + b"".join(b"MTrk" + struct.pack(">I", len(t)) + t for t in tracks)


def merge(pieces):
    """Parts of several transcriptions of consecutive windows: [(offset seconds, read result)]."""
    merged = {}
    for offset, result in pieces:
        for part in result["parts"]:
            key = (part["name"], part["program"], part["drums"])
            target = merged.setdefault(key, {**part, "notes": []})
            target["notes"].extend([[round(s + offset, 4), round(e + offset, 4), *rest] for s, e, *rest in part["notes"]])
    parts = list(merged.values())
    duration = max((n[1] for part in parts for n in part["notes"]), default=0.0)
    return {"parts": parts, "duration": round(duration, 4), "tracks": len(parts)}


# General MIDI voices: choir aahs, voice oohs, synth voice and the "voice" lead.
VOICE_PROGRAMS = {52, 53, 54, 85}
VOICE_NAMES = ("voice", "vocal", "sing", "choir")


def voice_parts(parts):
    """The parts of a vocal track's transcription that are the voice.

    Multi-instrument transcribers hear more than one instrument in a voice: on a rapped
    vocal, dettato wrote a voice part, a harp part that repeats it at the wrong pitch,
    and drums on the consonants. Drum parts go; of several pitched parts, those named or
    programmed as a voice stay, or else the busiest one.
    """
    pitched = [part for part in parts if not part.get("drums")]
    if len(pitched) <= 1:
        return pitched
    voices = [
        part for part in pitched
        if part.get("program") in VOICE_PROGRAMS or any(word in part.get("name", "").lower() for word in VOICE_NAMES)
    ]
    return voices or [max(pitched, key=lambda part: len(part["notes"]))]


def sung(parts, voiced, rate=100):
    """The notes of `parts` that sound mostly where `voiced` (one flag per 1/rate s) is set."""
    kept = []
    for part in parts:
        notes = []
        for note in part["notes"]:
            begin = int(note[0] * rate)
            frames = voiced[begin : max(int(note[1] * rate), begin + 1)]
            if len(frames) and frames.mean() >= 0.5:
                notes.append(note)
        if notes:
            kept.append({**part, "notes": notes})
    return kept
