"""What sets one family of audio.cpp models apart from the others.

The server declares the options of a model, and most families need nothing beside that. What it
does not declare stands here, once for each family, and not in the recipe of an installed model:
a song keeps the hash of its recipe and goes on only with the same one.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
import re

# The tone of OmniVoice is made of these words, at most one of each group: anything else its engine
# refuses (resolve_instruct in src/models/omnivoice/prompt_builder.cpp).
OMNIVOICE_WORDS = {
    "voice": ["female", "male"],
    "age": ["child", "teenager", "young adult", "middle-aged", "elderly"],
    "pitch": ["very low pitch", "low pitch", "moderate pitch", "high pitch", "very high pitch"],
    "delivery": ["whisper"],
    "accent": [
        "american accent", "british accent", "australian accent", "canadian accent", "indian accent",
        "chinese accent", "japanese accent", "korean accent", "portuguese accent", "russian accent",
        "东北话", "四川话", "河南话", "陕西话", "甘肃话", "宁夏话", "济南话", "青岛话", "石家庄话", "贵州话", "云南话", "桂林话",
    ],
}
# It takes most of them in Chinese too.
OMNIVOICE_CHINESE = {
    "女": "female", "男": "male",
    "儿童": "child", "少年": "teenager", "青年": "young adult", "中年": "middle-aged", "老年": "elderly",
    "极低音调": "very low pitch", "低音调": "low pitch", "中音调": "moderate pitch", "高音调": "high pitch", "极高音调": "very high pitch",
    "耳语": "whisper",
}


def tone(text, groups):
    """A tone that is made of the words of a model, as the model writes them."""
    words = [OMNIVOICE_CHINESE.get(word, word) for word in re.split(r"\s*[,，]\s*", text.strip().lower()) if word]
    words = list(dict.fromkeys(words))
    found = [sum(word in group for word in words) for group in groups.values()]
    if max(found) > 1 or sum(found) < len(words):
        known = "; ".join(", ".join(group) for group in groups.values())
        raise ValueError(f"The tone of this model is made of these words, at most one of each group: {known}")
    return ", ".join(words)


# The speakers of Qwen3-TTS by the language they were recorded in; without one the model refuses.
QWEN3_SPEAKERS = (
    ("[\uac00-\ud7af]", "sohee"),
    ("[\u3040-\u30ff]", "ono_anna"),
    ("[\u4e00-\u9fff]", "vivian"),
    ("", "ryan"),
)


def qwen3_speaker(text):
    return next(name for letters, name in QWEN3_SPEAKERS if re.search(letters, text))


@dataclass(frozen=True)
class Family:
    # Songs and sounds. ``always`` goes with every request.
    always: dict = field(default_factory=dict)
    # The option that the description is read from, beside the text of the request or in its
    # place: then the text is the lyrics, and the model needs some.
    description: str | None = None
    lyrics_as_text: bool = False
    # What it takes for lyrics where nothing is sung. Most understand lyrics that are empty.
    no_words: str | None = None
    # It ends a song without a length by itself, where the build has the option for that.
    natural_length: bool = False

    # Speech.
    speech_route: bool = True  # spoken lines are its speech task, not one of generation
    tone_words: dict | None = None  # the words a tone is made of, where it takes no others
    speaker: Callable | None = None  # names a speaker for a text, where the model has to be told one
    voice_beside_options: bool = False  # the voice is a field of the request itself
    espeak: bool = False  # reads its phonemes from eSpeak NG

    # The Studio. The most seconds of a recording that it reads well at once.
    window: float | None = None
    # Its counter is a fixed list of stages, not chunks of the audio: the counts fill the bar but
    # give no estimate of the time left.
    phased: bool = False
    words_of_notes: bool = False  # says which word each note is sung on
    # It is asked for timed notes, because the chords are notes too in the MIDI file it writes.
    lead_sheet: bool = False
    pitch_option: str | None = None  # the option that moves the voice by semitones
    whole_semitones: bool = False


FAMILIES = {
    "ace_music": Family(natural_length=True),
    "heartmula": Family(description="tags", lyrics_as_text=True),
    "yue2": Family(description="style", lyrics_as_text=True),
    # Without lyrics it would sing its text, and it hums to section marks alone.
    "groovamusic": Family(description="style", lyrics_as_text=True, no_words="[instrumental]"),
    "stable_audio": Family(description="prompt"),
    # A model of videos: the smallest picture, which is not asked for. Its spoken lines are made like its sounds.
    "minimax_h3": Family(always=dict(height=32, width=32, return_video=False), speech_route=False),
    "omnivoice": Family(tone_words=OMNIVOICE_WORDS),
    "qwen3_tts": Family(speaker=qwen3_speaker),
    "pocket_tts": Family(voice_beside_options=True),
    "pocket_tts_small": Family(voice_beside_options=True),
    "kokoro_tts": Family(espeak=True),
    "sheetsage2": Family(lead_sheet=True),
    "rosvot": Family(window=150.0, phased=True, words_of_notes=True),
    "soulx_singer": Family(pitch_option="pitch_shift"),
    # It stays faithful only within one context. Its own long-input path leaves sound in the
    # source's silences (measured: -7 dB against its sung level over 60 s, -24 dB within one
    # 20 s window).
    "seed_vc": Family(window=25.0, pitch_option="semitone_shift", whole_semitones=True),
}


def family_of(config):
    """What is special about the model of a recipe."""
    return FAMILIES.get(config.get("family"), Family())
