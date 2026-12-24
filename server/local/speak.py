# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = [
#   "kokoro-onnx==0.6.1",
# ]
# ///
"""Local text-to-speech worker for the KodeBots media studio.

Runs Kokoro through the kokoro-onnx package (https://github.com/thewh1teagle/kokoro-onnx,
https://pypi.org/project/kokoro-onnx/). Started by media.mjs with `uv run --offline --script`,
so it never touches the network and never installs into the global Python.

Protocol: one JSON object per line on stdin, one JSON object per line on stdout.
  -> {"id": 1, "op": "speak", "chunks": ["..."], "voice": "pf_dora", "lang": "pt", "speed": 1.0, "out": "x.wav"}
  <- {"id": 1, "progress": 1, "total": 3}
  <- {"id": 1, "ok": true, "seconds": 4.2, "sample_rate": 24000}
"""

import json
import os
import sys

# Libraries print to stdout; the protocol owns it, so everything else goes to stderr.
_out = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8", newline="\n")
sys.stdout = sys.stderr


def send(obj):
    _out.write(json.dumps(obj, ensure_ascii=False) + "\n")
    _out.flush()


def arg(name, default=None):
    if name in sys.argv:
        i = sys.argv.index(name)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return default


# espeak-ng language per KodeBots language. The Portuguese and Spanish codes are the ones in
# the maintainer's examples (examples/portuguese.py, examples/spanish.py).
ESPEAK_LANG = {"en": "en-us", "pt": "pt-br", "es": "es"}

# Seconds of silence between two sentences groups, so the joins do not sound glued.
GAP_SECONDS = 0.3


class Speaker:
    def __init__(self, model_path, voices_path):
        from kokoro_onnx import Kokoro

        self.kokoro = Kokoro(model_path, voices_path)
        self.backends = {}

    def voices(self):
        return sorted(self.kokoro.voices.files)

    def phonemes(self, text, lang):
        """Phonemes the way Kokoro was trained to read them for non-English languages.

        Same steps as EspeakG2P in the Kokoro author's own G2P library, which the kokoro-onnx
        examples use for Portuguese and Spanish (https://github.com/hexgrad/misaki, file
        misaki/espeak.py, Apache 2.0). Done here with phonemizer, which kokoro-onnx already
        installs, because that library does not install on Python 3.13.
        """
        import phonemizer

        backend = self.backends.get(lang)
        if backend is None:
            backend = phonemizer.backend.EspeakBackend(
                language=ESPEAK_LANG[lang],
                preserve_punctuation=True,
                with_stress=True,
                tie="^",
                language_switch="remove-flags",
            )
            self.backends[lang] = backend
        text = text.replace("«", chr(8220)).replace("»", chr(8221))
        text = text.replace("(", "«").replace(")", "»")
        out = backend.phonemize([text])
        if not out:
            return ""
        ps = out[0].strip()
        # Kokoro has one symbol for each of these pairs.
        pairs = {
            "a^ɪ": "I", "a^ʊ": "W", "d^z": "ʣ", "d^ʒ": "ʤ", "e^ɪ": "A", "o^ʊ": "O",
            "ə^ʊ": "Q", "s^s": "S", "t^s": "ʦ", "t^ʃ": "ʧ", "ɔ^ɪ": "Y",
        }
        for old, new in sorted(pairs.items()):
            ps = ps.replace(old, new)
        ps = ps.replace("^", "").replace("-", "")
        return ps.replace("«", "(").replace("»", ")")

    def speak(self, req, progress):
        import wave

        import numpy as np

        lang = req.get("lang") or "en"
        if lang not in ESPEAK_LANG:
            raise ValueError("unknown language")
        voice = req["voice"]
        if voice not in self.kokoro.voices.files:
            return {"ok": False, "kind": "voice", "error": "voice not in the voices file", "voices": self.voices()}
        speed = float(req.get("speed") or 1.0)
        chunks = req["chunks"]
        frames = 0
        rate = 24000
        spoken = 0
        # Written chunk by chunk so a long text never sits in memory as one array.
        with wave.open(req["out"], "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(rate)
            for i, chunk in enumerate(chunks):
                try:
                    if lang == "en":
                        samples, rate = self.kokoro.create(chunk, voice=voice, speed=speed, lang=ESPEAK_LANG[lang])
                    else:
                        ps = self.phonemes(chunk, lang)
                        if not ps.strip():
                            raise ValueError("nothing to say")
                        samples, rate = self.kokoro.create(ps, voice=voice, speed=speed, is_phonemes=True)
                except ValueError as e:
                    # A piece with only symbols or emoji has no sound; skip it and go on.
                    print(f"skipped a piece: {e}", file=sys.stderr)
                    progress(i + 1, len(chunks))
                    continue
                if spoken:
                    gap = np.zeros(int(GAP_SECONDS * rate), dtype="<i2")
                    wav.writeframes(gap.tobytes())
                    frames += len(gap)
                pcm = (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2")
                wav.writeframes(pcm.tobytes())
                frames += len(pcm)
                spoken += 1
                progress(i + 1, len(chunks))
        if not spoken:
            return {"ok": False, "kind": "empty", "error": "no speakable text"}
        return {"ok": True, "seconds": round(frames / rate, 3), "sample_rate": rate}


def check():
    import importlib.metadata as md

    import kokoro_onnx  # noqa: F401
    import numpy  # noqa: F401
    import onnxruntime  # noqa: F401
    import phonemizer  # noqa: F401

    send({"ok": True, "packages": {"kokoro-onnx": md.version("kokoro-onnx"), "onnxruntime": md.version("onnxruntime")}})


def serve():
    model_path, voices_path = arg("--model"), arg("--voices")
    import kokoro_onnx  # noqa: F401  (fail before "ready" when the packages are not installed)

    send({"event": "ready"})
    speaker = None
    # Read on the main thread, one job at a time. A second thread waiting on stdin would freeze
    # Windows while a library loads (its start-up code asks about the same pipe and never gets an answer).
    # End of input means the parent is gone, and the loop ends with it.
    for raw in sys.stdin.buffer:
        try:
            req = json.loads(raw.decode("utf-8"))
        except Exception:
            continue
        rid = req.get("id")
        try:
            if speaker is None:
                speaker = Speaker(model_path, voices_path)
            if req.get("op") == "voices":
                send({"id": rid, "ok": True, "voices": speaker.voices()})
            elif req.get("op") == "speak":
                res = speaker.speak(req, lambda done, total: send({"id": rid, "progress": done, "total": total}))
                res["id"] = rid
                send(res)
            else:
                send({"id": rid, "ok": False, "kind": "op", "error": "unknown op"})
        except Exception as e:  # noqa: BLE001
            import traceback

            traceback.print_exc()
            send({"id": rid, "ok": False, "kind": "error", "error": f"{type(e).__name__}: {e}"})


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        serve()
