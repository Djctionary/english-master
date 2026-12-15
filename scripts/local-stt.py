"""Optional development transcription. Read audio from stdin, return JSON on stdout."""
import io
import json
import sys

from faster_whisper import WhisperModel

model = WhisperModel("large-v3", local_files_only=True, device="cuda", compute_type="float16")
segments, _ = model.transcribe(
    io.BytesIO(sys.stdin.buffer.read()), language="en", beam_size=2,
    word_timestamps=True, condition_on_previous_text=False, vad_filter=True,
)
words = [
    {"text": word.word.strip(), "start": word.start, "end": word.end}
    for segment in segments for word in segment.words if word.word.strip()
]
print(json.dumps({"text": " ".join(w["text"] for w in words), "words": words}))
