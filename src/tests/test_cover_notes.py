"""The score of a cover out of MIDI and MusicXML files and of tunes in ABC. All are written here."""

from io import BytesIO
import re
import struct
import unittest
import zipfile

import numpy as np

from acemusic import abcnotation, midi, musicxml
from acemusic.cover import notes

HEAD = 'V: Vocal clef=treble name="Vocal Melody" snm="Vocal"\nV: Ins clef=treble name="Ins Melody" snm="Inst."\n'


def chunk(name, body):
    return name + struct.pack(">I", len(body)) + body


def track(*events):
    """Events of a track as (tick, bytes), in any order."""
    body, last = b"", 0
    for tick, event in sorted(events, key=lambda event: event[0]):
        body += midi._vlq(tick - last) + event
        last = tick
    return chunk(b"MTrk", body + b"\x00\xff\x2f\x00")


def meta(kind, data):
    return bytes([0xFF, kind]) + midi._vlq(len(data)) + data


def sounding(channel, *played):
    """Notes as (beat, beats, pitch) at 480 ticks a beat."""
    return [
        event
        for beat, beats, pitch in played
        for event in (
            (round(beat * 480), bytes([0x90 | channel, pitch, 90])),
            (round((beat + beats) * 480) - 1, bytes([0x80 | channel, pitch, 0])),
        )
    ]


def song(*tracks):
    return chunk(b"MThd", struct.pack(">HHH", 1, len(tracks), 480)) + b"".join(tracks)


# Two bars of three beats in G at 90, with words, chords, a bass and drums.
SAID = [
    (0, meta(0x51, round(60e6 / 90).to_bytes(3, "big"))),
    (0, meta(0x58, bytes([3, 2, 24, 8]))),
    (0, meta(0x59, bytes([1, 0]))),
    (0, meta(0x06, b"Verse 1")),
]
SUNG = [(0, 1, 67), (1, 1, 71), (2, 1, 74), (3, 2, 72), (5, 1, 66)]
WORDS = [(0, b"Sil"), (480, b"ver "), (960, b"moon"), (1440, b" ri"), (2400, b"ses")]
WALTZ = song(
    track(*SAID),
    track(
        (0, meta(3, b"Grand Piano")),
        *sounding(
            0,
            *[(b, 1, p) for b in (1, 2) for p in (59, 62, 67)],
            *[(b, 1, p) for b in (4, 5) for p in (60, 62, 66, 69)],
        ),
    ),
    track((0, meta(3, b"Lead Vocal")), *[(at, meta(5, word)) for at, word in WORDS], *sounding(1, *SUNG)),
    track((0, meta(3, b"Bass")), (0, b"\xc2\x21"), *sounding(2, (0, 3, 43), (3, 3, 50))),
    track((0, meta(3, b"Kit")), *sounding(9, *[(beat, 1, 36) for beat in range(6)])),
)


def xml(parts, names=("Voice",)):
    listed = "".join(
        f'<score-part id="P{n}"><part-name>{name}</part-name></score-part>' for n, name in enumerate(names)
    )
    played = "".join(f'<part id="P{n}">{part}</part>' for n, part in enumerate(parts))
    return f'<?xml version="1.0"?><score-partwise><work><work-title>Evening</work-title></work><part-list>{listed}</part-list>{played}</score-partwise>'.encode()


def note(step, octave, duration, words=(), more=""):
    sung = "".join(
        f'<lyric number="{n + 1}"><syllabic>{how}</syllabic><text>{word}</text></lyric>'
        for n, (how, word) in enumerate(words)
    )
    return f"<note><pitch><step>{step}</step><octave>{octave}</octave></pitch><duration>{duration}</duration>{more}{sung}</note>"


SIGNS = "<attributes><divisions>1</divisions><key><fifths>-1</fifths><mode>major</mode></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>"
CHORD = "<harmony><root><root-step>{}</root-step></root><kind>{}</kind></harmony>"


class Midi(unittest.TestCase):
    def test_a_song_becomes_the_score_a_cover_follows(self):
        read = notes.score(WALTZ)
        self.assertEqual(
            read["abc"],
            "X:1\nT:\nM:3/4\nL:1/16\nQ:1/4=90\n" + HEAD + 'K:G\n% verse\nV: Vocal\n"G"G4B4d4|"D7"c8F4|\nV: Ins\nZ2|\n',
        )
        self.assertEqual(read["seconds"], 4)
        self.assertEqual(read["lyrics"], "[Verse 1]\nSilver moon rises")
        self.assertEqual([part["name"] for part in read["parts"]], ["Grand Piano", "Lead Vocal", "Bass"])
        self.assertEqual(read["part"], 1)

    def test_another_track_can_be_sung(self):
        read = notes.score(WALTZ, 2)
        self.assertIn('V: Vocal\n"G"G,,12|"D7"D,12|\n', read["abc"])
        self.assertEqual((read["part"], read["lyrics"]), (2, ""))
        with self.assertRaisesRegex(ValueError, "3 tracks"):
            notes.score(WALTZ, 3)

    def test_a_karaoke_file_keeps_its_words_in_a_track_of_their_own(self):
        words = "@T Title|\\夜|空|に|/星|が|降る".split("|")
        file = song(
            track(*[(max(0, 480 * (n - 1)), meta(1, word.encode("shift_jis"))) for n, word in enumerate(words)]),
            track(*sounding(0, *[(beat, 1, 60 + beat) for beat in range(6)])),
        )
        self.assertEqual(notes.score(file)["lyrics"], "夜空に\n星が降る")

    def test_chinese_words_are_not_read_as_another_script(self):
        file = song(
            track(
                *[(480 * n, meta(5, word.encode("gb18030"))) for n, word in enumerate("月亮代表我的心")],
                *sounding(0, *[(n, 1, 60) for n in range(7)]),
            )
        )
        self.assertEqual(notes.score(file)["lyrics"], "月亮代表我的心")

    def test_a_file_that_only_holds_seconds_gets_its_beats_back(self):
        # As a transcription is written: seconds, at a tempo of 120 that means nothing.
        random, second = np.random.default_rng(5), 60 / 93.0
        tune = [(0, 1, 60), (1, 0.5, 62), (1.5, 0.5, 64), (2, 2, 67), (4, 1.5, 65), (5.5, 0.5, 64), (6, 2, 62)]
        sung = [(8 * turn + at, beats, pitch) for turn in range(8) for at, beats, pitch in tune]
        bass = [(4 * bar, 4, 36 + 7 * (bar % 2)) for bar in range(16)]
        parts = [
            {
                "name": name,
                "notes": [
                    [0.7 + at * second + random.normal(0, 0.012), 0.7 + (at + beats) * second, pitch, 90]
                    for at, beats, pitch in played
                ],
            }
            for name, played in (("Vocals", sung), ("Bass", bass))
        ]
        abc = notes.score(midi.write(parts))["abc"]
        self.assertAlmostEqual(float(abc.split("Q:1/4=")[1].split("\n")[0]), 93, delta=0.3)
        self.assertIn("C4D2E2G8|", abc.replace('"', "").replace("Z", ""))

    def test_a_score_written_as_midi_comes_back_as_it_was(self):
        first = notes.score(WALTZ)
        played = [(0.5 + at, 0.5 + at + beats, pitch) for at, beats, pitch in SUNG]
        file = song(
            track(*SAID),
            track((0, meta(3, b"Vocals")), *sounding(0, *[(at - 0.5, end - at, pitch) for at, end, pitch in played])),
        )
        tune = [re.sub('"[^"]*"', "", line) for line in first["abc"].splitlines() if "G4" in line]
        self.assertIn(tune[0], re.sub('"[^"]*"', "", notes.score(file)["abc"]))

    def test_damaged_files_are_refused_with_words(self):
        for file in (WALTZ, xml([f'<measure number="1">{SIGNS}{note("F", 4, 4)}</measure>'])):
            for length in range(0, len(file), 7):
                try:
                    notes.score(file[:length])
                except ValueError as refused:
                    self.assertTrue(str(refused))
        for file, words in (
            (b"ID3", "Choose a MIDI"),
            (song(track()), "no notes"),
            (song(track(*sounding(9, (0, 1, 36)))), "no notes"),
        ):
            with self.assertRaisesRegex(ValueError, words):
                notes.score(file)


class MusicXml(unittest.TestCase):
    def test_repeats_endings_and_the_words_of_each_turn(self):
        file = xml(
            [
                f'<measure number="0" implicit="yes">{SIGNS}{note("C", 4, 1, [("single", "Oh")])}</measure>'
                f'<measure number="1"><barline location="left"><repeat direction="forward"/></barline>{CHORD.format("F", "major")}'
                f"{note('F', 4, 2, [('begin', 'qui'), ('single', 'The')])}{note('A', 4, 2, [('end', 'et'), ('single', 'moon')])}</measure>"
                f'<measure number="2"><barline location="left"><ending number="1" type="start"/></barline>{CHORD.format("B", "minor-seventh")}{note("G", 4, 4)}'
                '<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline></measure>'
                f'<measure number="3"><barline location="left"><ending number="2" type="start"/></barline>{note("B", 4, 4, [("single", "x"), ("single", "rose")], "<accidental>flat</accidental>")}'
                '<barline location="right"><ending number="2" type="stop"/></barline></measure>'
            ]
        )
        read = notes.score(file)
        self.assertEqual(read["title"], "Evening")
        self.assertTrue(
            read["abc"].endswith(
                "% intro\nV: Vocal\nz12C4|\nV: Ins\nZ|\n"
                '% verse\nV: Vocal\n"F"F8A8|"Bm7"G16|"F"F8A8|"F"=B16|\nV: Ins\nZ4|\n'
            ),
            read["abc"],
        )
        self.assertEqual(read["lyrics"], "Oh quiet The moon rose")
        packed = BytesIO()
        with zipfile.ZipFile(packed, "w") as archive:
            archive.writestr(
                "META-INF/container.xml",
                '<container><rootfiles><rootfile full-path="a/score.xml"/></rootfiles></container>',
            )
            archive.writestr("a/score.xml", file)
        self.assertEqual(notes.score(packed.getvalue()), read)

    def test_an_instrument_that_transposes_is_read_as_it_sounds(self):
        signs = SIGNS.replace(
            "</attributes>", "<transpose><diatonic>-1</diatonic><chromatic>-2</chromatic></transpose></attributes>"
        )
        sheet = musicxml.read_beats(xml([f'<measure number="1">{signs}{note("C", 5, 4)}</measure>']))
        self.assertEqual(sheet["parts"][0]["notes"][0][:3], [0, 4, 70])

    def test_entities_are_not_expanded(self):
        file = b'<?xml version="1.0"?><!DOCTYPE a [<!ENTITY b "c">]><score-partwise>&b;</score-partwise>'
        with self.assertRaises(ValueError):
            notes.score(file)


class Writing(unittest.TestCase):
    def sheet(self, sung, keys=(), bars=2):
        return {
            "parts": [
                {
                    "name": "Voice",
                    "program": 0,
                    "drums": False,
                    "track": 0,
                    "words": [],
                    "notes": [[at, end, pitch, 80] for at, end, pitch in sung],
                }
            ],
            "tempos": [(0.0, 100.0)],
            "bars": [(4.0 * bar, 4, 4) for bar in range(bars)],
            "keys": list(keys),
            "chords": [],
            "marks": [],
        }

    def write(self, *args, **more):
        sheet = self.sheet(*args, **more)
        return notes._write(sheet, sheet["parts"], 0)[0]

    def test_an_accidental_is_written_where_readers_could_differ(self):
        # After F natural, the F sharp of the key an octave higher needs a sign for some readers.
        abc = self.write([(0, 1, 65), (1, 2, 78), (2, 3, 65), (4, 5, 66)], [(0, 1, "major")])
        self.assertIn('=F4^f4=F4z4|"D"F4z12|', abc)

    def test_a_note_over_the_bar_line_is_tied(self):
        self.assertIn('C8-|"C"C4z12|', self.write([(1, 2, 60), (2, 5, 60)], [(0, 0, "major")]))

    def test_a_song_has_the_key_it_is_in_most_of_the_time(self):
        keys = [(0, 0, "major"), (4, -7, "major")]
        abc = self.write([(0, 4, 60), (4, 8, 64), (8, 12, 68)], keys, bars=3)
        self.assertEqual(re.findall("K:.*", abc), ["K:B"])

    def test_a_long_song_gets_its_sections(self):
        # Four silent bars, eight sung low and eight high, four silent, eight high, and two silent.
        low, high = ([(at, at + 1, pitch + at % 3) for at in range(32)] for pitch in (60, 70))
        sung = [
            (start + at, start + end, pitch)
            for start, part in ((16, low), (48, high), (96, high))
            for at, end, pitch in part
        ]
        sheet = self.sheet(sung, [(0, 0, "major")], bars=34)
        sheet["parts"].append({**sheet["parts"][0], "name": "Piano", "notes": [[n, n + 1, 72, 80] for n in range(136)]})
        abc, _ = notes._write(sheet, sheet["parts"], 0)
        self.assertEqual(re.findall("% (.*)", abc), ["intro", "verse", "chorus", "interlude", "chorus", "outro"])
        # An instrument has the melody only where nobody sings.
        ins = [line for voice, line in re.findall("V: (Ins|Vocal)\n(.*)", abc) if voice == "Ins"]
        self.assertEqual(ins, ["c4c4c4c4|" * 4, *["Z4|"] * 4, "c4c4c4c4|" * 4, *["Z4|"] * 2, "c4c4c4c4|" * 2])

    def test_the_sections_a_file_names_win(self):
        sheet = self.sheet([(at, at + 1, 60) for at in range(64)], bars=16)
        sheet["marks"] = [(0.0, "Verse 1"), (16.0, "Verse 2"), (32.0, "副歌"), (48.0, "Solo in A")]
        self.assertEqual(
            re.findall("% (.*)", notes._write(sheet, sheet["parts"], 0)[0]), ["verse", "chorus", "interlude"]
        )

    def test_a_chord_has_a_name_the_models_know(self):
        sheet = self.sheet([(at, at + 1, 60) for at in range(16)], bars=4)
        sheet["chords"] = [(0.0, "Caug"), (4.0, "Ddim7/F"), (8.0, None), (12.0, "G7")]
        self.assertIn('"C"C4C4C4C4|"Dm7b5/F"C4C4C4C4|C4C4C4C4|"G7"C4', notes._write(sheet, sheet["parts"], 0)[0])

    def test_a_tune_without_chords_gets_some(self):
        bars = [(60, 64, 67), (65, 69, 72), (67, 71, 74), (60, 64, 67)]
        sung = [(4 * bar + n, 4 * bar + n + 1, chord[n % 3]) for bar, chord in enumerate(bars) for n in range(4)]
        self.assertEqual(
            re.findall('"([A-G][^ "]*)"', self.write(sung, [(0, 0, "major")], bars=4)), ["C", "F", "G", "C"]
        )

    def test_short_notes_get_a_finer_grid(self):
        self.assertIn(
            "L:1/32", self.write([(n / 8, (n + 1) / 8, 60 + n % 2) for n in range(32)], [(0, 0, "major")], bars=1)
        )


class Abc(unittest.TestCase):
    """Tunes in ABC, brought into the form the models know."""

    def sheet(self, text):
        return abcnotation.read_beats(text)

    def played(self, text, head="M:4/4\nL:1/4\nK:C\n"):
        """The notes as (beat, beats, pitch)."""
        sheet = self.sheet("X:1\n" + head + text)
        return [(round(at, 3), round(end - at, 3), pitch) for at, end, pitch, _ in sheet["parts"][0]["notes"]]

    def test_an_ordinary_tune_becomes_a_score_of_two_voices(self):
        tune = (
            'X:1\nT:Waltz\nM:3/4\nL:1/8\nQ:1/4=100\nK:G % in G\nP:Verse\n"G"G2 B2 d2|"D/F#"~d6||\n'
            "w:Snow falls down\n% the second part\n[P:Chorus]\n[M:4/4]c8|d8|]"
        )
        self.assertEqual(
            notes.as_heard(tune),
            "X:1\nT:\nM:3/4\nL:1/16\nQ:1/4=100\n"
            + HEAD
            + 'K:G\n% verse\nV: Vocal\n"G"G4B4d4|"D/F#"d12|\nV: Ins\nZ2|\n'
            + '% chorus\nV: Vocal\nM:4/4\n"D/F#"c16|"D/F#"d16|\nV: Ins\nM:4/4\nZ2|\n',
        )

    def test_a_score_of_the_models_stays_as_it_is(self):
        own = notes.score(WALTZ)["abc"]
        for score in (own, own.replace("% verse\n", ""), "X:1\nM:4/4\nV: Vocal\nV: Ins\nK:C\nV: Vocal\nCDEF|"):
            self.assertEqual(notes.as_heard(score), score)

    def test_what_cannot_be_read_stays_as_it_is(self):
        for score in ("X:1\nK:C\nz8|", "X:1\nK:C\n%%text\n", "K:"):
            self.assertEqual(notes.as_heard(score), score)

    def test_notes_without_a_key_line_are_in_c(self):
        for score in ("CDEF GABc|", "X:1\nT:Scale\n% up\nL:1/8\nCDEF GABc"):
            self.assertIn('K:C\n% verse\nV: Vocal\n"C"C2D2E2F2G2A2B2c2|\nV: Ins\nZ|', notes.as_heard(score))

    def test_a_tune_without_a_tempo_leaves_it_to_the_plan(self):
        self.assertNotIn("Q:", notes.as_heard("X:1\nK:C\nCDEF GABc|"))
        self.assertIn("Q:1/4=135\n", notes.as_heard("X:1\nQ:3/8=90\nK:C\nCDEF GABc|"))

    def test_lengths(self):
        self.assertEqual(
            self.played("C/ D3/2 E// F/4 G1/2 z|A>B c<<d|(3CDE (3:2:2FG2 z|[CE-]2 [EG]2|"),
            [(0, 0.5, 60), (0.5, 1.5, 62), (2, 0.25, 64), (2.25, 0.25, 65), (2.5, 0.5, 67)]
            + [(4, 1.5, 69), (5.5, 0.5, 71), (6, 0.25, 72), (6.25, 1.75, 74)]
            + [(8, 0.667, 60), (8.667, 0.667, 62), (9.333, 0.667, 64), (10, 0.667, 65), (10.667, 1.333, 67)]
            + [(13, 2, 60), (13, 4, 64), (15, 2, 67)],
        )

    def test_which_notes(self):
        self.assertEqual(
            [
                pitch
                for *_, pitch in self.played(
                    'F ^F F f|F2 _B,2-|B,2 [K:Dmix]F c\'|{cd}!trill!C"^now"=C .C C|', "L:1/4\nK:Gm\n"
                )
            ],
            [65, 66, 66, 77, 65, 58, 66, 84, 60, 60, 60, 60],
        )
        self.assertEqual(self.played("^F4-|F4|F4|"), [(0, 8, 66), (8, 4, 65)])

    def test_repeats_and_endings(self):
        order = [pitch for *_, pitch in self.played("|:C4|1 D4:|2 E4||F4|]\n|:G4:|A4|")]
        self.assertEqual(order, [60, 62, 60, 64, 65, 67, 67, 69])

    def test_a_pickup_ends_its_bar(self):
        self.assertEqual(self.played("G|C4|")[0], (3, 1, 67))

    def test_voices(self):
        sheet = self.sheet(
            'X:1\nM:4/4\nL:1/4\nV:1 name="Flute"\nV:2 name="Voice" octave=-1\nV:3 clef=perc\nK:C\n'
            "V:1\nc4|Z2|\nV:2\nZ|c4|d4|\n[V:3]C4|C4|C4|"
        )
        self.assertEqual([part["name"] for part in sheet["parts"]], ["Flute", "Voice", "3"])
        self.assertEqual([part["drums"] for part in sheet["parts"]], [False, False, True])
        self.assertEqual([note[:3] for note in sheet["parts"][1]["notes"]], [[4, 8, 60], [8, 12, 62]])

    def test_names_of_chords(self):
        for written, name in (
            ("Am", "Am"), ("F#m7b5", "F#m7b5"), ("Bbmaj9/D", "Bbmaj7/D"), ("G7sus4", "G7sus4"), ("Cadd9", "C"),
            ("A-7", "Am7"), ("Emin", "Em"), ("DM7", "Dmaj7"), ("Esus4", "Esus4"), ("B°", "Bdim"), ("G13", "G7"),
            ("N.C.", None), ("Chorus", False), ("D.C.", False), ("Fine", False), ("^slowly", False),
        ):  # fmt: skip
            self.assertEqual(abcnotation._chord(written), name, written)


if __name__ == "__main__":
    unittest.main()
