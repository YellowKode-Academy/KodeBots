# /// script
# requires-python = ">=3.10,<3.14"
# dependencies = [
#   "faster-whisper==1.2.1",
#   # faster-whisper 1.2.1 opens files with an argument that PyAV 19 removed (its own
#   # repository says so in faster_whisper/audio.py), so PyAV stays below 19 until the next release.
#   "av>=11,<19",
# ]
# ///
"""Local speech-to-text worker for the KodeBots media studio.

Runs Whisper through faster-whisper (https://github.com/SYSTRAN/faster-whisper,
https://pypi.org/project/faster-whisper/) on the CPU with int8 weights. The model is a plain
folder prepared by `media.mjs --setup transcribe`; giving the library a folder (and
local_files_only) keeps it from ever reaching for the Hugging Face Hub. Audio and video are
decoded by PyAV, which ships its own FFmpeg libraries, so FFmpeg is not needed here.

Protocol: one JSON object per line on stdin, one JSON object per line on stdout.
  -> {"id": 1, "op": "transcribe", "file": "C:/x/audio.wav", "language": "pt"}
  <- {"id": 1, "progress": 12.4, "total": 60.0}
  <- {"id": 1, "ok": true, "language": "pt", "duration": 60.0, "segments": [{"start": 0.0, "end": 3.1, "text": "..."}]}
"""

import json
import os
import sys

# Libraries print to stdout; the protocol owns it, so everything else goes to stderr.
_out = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8", newline="\n")
sys.stdout = sys.stderr

# Belt and braces: the model is local, the hub must not be called.
os.environ["HF_HUB_OFFLINE"] = "1"


def send(obj):
    _out.write(json.dumps(obj, ensure_ascii=False) + "\n")
    _out.flush()


def arg(name, default=None):
    if name in sys.argv:
        i = sys.argv.index(name)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return default


def load(model_dir):
    from faster_whisper import WhisperModel

    # Half the logical cores, between 4 and 8: the library's default of 4 leaves bigger machines idle.
    threads = max(4, min(8, (os.cpu_count() or 4) // 2))
    return WhisperModel(model_dir, device="cpu", compute_type="int8", cpu_threads=threads, local_files_only=True)


def transcribe(model, req, progress):
    try:
        segments, info = model.transcribe(
            req["file"],
            language=req.get("language") or None,
            beam_size=5,
            # Skips long silences, where Whisper tends to invent text.
            vad_filter=True,
        )
        out = []
        for seg in segments:
            text = seg.text.strip()
            if text:
                out.append({"start": round(seg.start, 3), "end": round(seg.end, 3), "text": text})
            progress(round(seg.end, 2), round(info.duration, 2))
    except Exception as e:  # noqa: BLE001
        import av

        # PyAV raises these when the file is not audio or video it can read, or has no sound track.
        if isinstance(e, (av.error.FFmpegError, IndexError)):
            print(f"could not decode: {type(e).__name__}: {e}", file=sys.stderr)
            return {"ok": False, "kind": "decode", "error": f"{type(e).__name__}: {e}"}
        raise
    return {
        "ok": True,
        "language": info.language,
        "language_probability": round(float(info.language_probability), 3),
        "duration": round(float(info.duration), 3),
        "segments": out,
    }


def check():
    import importlib.metadata as md

    import av  # noqa: F401
    import ctranslate2  # noqa: F401
    import faster_whisper  # noqa: F401

    send({"ok": True, "packages": {"faster-whisper": md.version("faster-whisper"), "ctranslate2": md.version("ctranslate2")}})


def serve():
    model_dir = arg("--model")
    import faster_whisper  # noqa: F401  (fail before "ready" when the packages are not installed)

    send({"event": "ready"})
    model = None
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
            if model is None:
                model = load(model_dir)
            if req.get("op") == "transcribe":
                res = transcribe(model, req, lambda done, total: send({"id": rid, "progress": done, "total": total}))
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
