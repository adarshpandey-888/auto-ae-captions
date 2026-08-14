"""
=====================================================================
 AUTO CAPTION PIPELINE - Video se seedha AE me trending captions
=====================================================================
Kya karta hai (ek hi command me):
  1. Video se audio nikalta hai (ffmpeg)
  2. Whisper se audio ko transcribe karta hai (word-level timestamps,
     koi bhi language auto-detect ho jati hai)
  3. AE script ke liye compatible JSON file banata hai
  4. After Effects ko khud launch/trigger karke us project me
     auto_trending_captions.jsx run kara deta hai

SETUP (ek baar karna hai):
  1. Python 3.9+ hona chahiye (tumhare paas already hai)
  2. Ffmpeg install karo:
       Windows: https://ffmpeg.org/download.html (PATH me add karo)
       Mac:     brew install ffmpeg
  3. Whisper install karo:
       pip install -U openai-whisper
     (Pehli baar chalane par model download hoga internet se, ~150MB-3GB
      depending on model size - ek baar hi hoga, phir offline chalega)
  4. auto_trending_captions.jsx isi folder me rakho (ya path adjust karo)

USAGE:
  python auto_caption_pipeline.py "video.mp4" "project.aep"

  Optional flags:
  python auto_caption_pipeline.py "video.mp4" "project.aep" --model small --lang hi

NOTE: Tumhara AE project (.aep) me ek composition already bana hona
      chahiye jisme captions add karni hain - wahi active/first comp
      use hogi.
=====================================================================
"""

import argparse
import json
import os
import platform
import re
import subprocess
import sys
import tempfile


# ------------------------- PATHS (apne system ke hisaab se check/update karo) -------------------------
AE_JSX_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "auto_trending_captions.jsx")

# After Effects executable path - apna version/path yaha set karo
AFTEREFFECTS_PATH_WINDOWS = r"C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe"
AFTEREFFECTS_APP_NAME_MAC = "Adobe After Effects 2026"

# Whisper model weights (150MB-3GB) yaha download/store honge - C drive
# space bachane ke liye D drive (ya kisi bhi drive) ka path daal do.
# None rakhoge to default location use hogi (C:\Users\<naam>\.cache\whisper)
WHISPER_MODEL_CACHE_DIR = r"D:\downloads ae\whisper_models"
# --------------------------------------------------------------------------------------------------


def extract_audio(video_path, out_wav):
    print("[1/4] Audio nikal raha hu video se...")
    cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-ar", "16000", "-ac", "1", "-vn",
        out_wav
    ]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if result.returncode != 0:
        print(result.stdout.decode(errors="ignore"))
        raise RuntimeError("ffmpeg fail ho gaya - check karo ffmpeg installed/PATH me hai ya nahi")


def transcribe_with_whisper(wav_path, model_size="base", language=None):
    print(f"[2/4] Whisper se transcribe kar raha hu (model={model_size})... ismein thoda time lagega")
    import whisper  # openai-whisper package

    download_root = None
    if WHISPER_MODEL_CACHE_DIR:
        os.makedirs(WHISPER_MODEL_CACHE_DIR, exist_ok=True)
        download_root = WHISPER_MODEL_CACHE_DIR
        print(f"      Model weights yaha save/load honge: {download_root}")

    model = whisper.load_model(model_size, download_root=download_root)
    options = {"word_timestamps": True}
    if language:
        options["language"] = language  # e.g. "hi", "en" - warna auto-detect hoga

    result = model.transcribe(wav_path, **options)
    return result  # dict with 'segments', each having 'words'


def build_ae_json(whisper_result, out_json):
    print("[3/4] AE ke liye JSON bana raha hu...")
    words_out = []
    for seg in whisper_result.get("segments", []):
        for w in seg.get("words", []):
            text = (w.get("word") or "").strip()
            if not text:
                continue
            words_out.append({
                "word": text,
                "start": round(w["start"], 3),
                "end": round(w["end"], 3)
            })

    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(words_out, f, ensure_ascii=False, indent=2)

    print(f"      -> {len(words_out)} words JSON me likhe: {out_json}")
    return words_out


def patch_jsx_config(jsx_path, json_path):
    """auto_trending_captions.jsx ke CONFIG.filePath aur inputFormat ko
    is run ke liye patch karta hai (ek temp copy banake, original untouched rehta hai)."""
    with open(jsx_path, "r", encoding="utf-8") as f:
        content = f.read()

    # normalize path for JSX (forward slashes safest cross-platform in ExtendScript)
    safe_path = json_path.replace("\\", "/")

    content = re.sub(r'inputFormat:\s*"[^"]*"', 'inputFormat: "json"', content)
    content = re.sub(r'filePath:\s*"[^"]*"', f'filePath: "{safe_path}"', content)

    patched_path = os.path.join(tempfile.gettempdir(), "auto_trending_captions_run.jsx")
    with open(patched_path, "w", encoding="utf-8") as f:
        f.write(content)

    return patched_path


def run_after_effects(project_path, jsx_path):
    print("[4/4] After Effects launch/trigger kar raha hu...")
    system = platform.system()

    if system == "Windows":
        if not os.path.exists(AFTEREFFECTS_PATH_WINDOWS):
            print("      AfterFX.exe nahi mila is path pe - script ke top me")
            print("      AFTEREFFECTS_PATH_WINDOWS update karo apne install ke hisaab se.")
            return
        cmd = [AFTEREFFECTS_PATH_WINDOWS, project_path, "-r", jsx_path]
        subprocess.Popen(cmd)

    elif system == "Darwin":  # macOS
        # Pehle project open karo
        subprocess.run(["open", "-a", AFTEREFFECTS_APP_NAME_MAC, project_path])
        print("      AE project open ho raha hai... uske load hone ka wait karo,")
        print("      phir manually ye script Run Script File se chalao (Mac CLI -r")
        print("      flag reliably kaam nahi karta AE ke saath), ya niche path use karo:")
        print(f"      {jsx_path}")

    else:
        print("      Ye OS auto-detect nahi hua. Manually AE me project kholo aur")
        print(f"      File > Scripts > Run Script File se ye file chalao: {jsx_path}")


def main():
    parser = argparse.ArgumentParser(description="Video se AE trending captions - full auto pipeline")
    parser.add_argument("video", help="Input video file path")
    parser.add_argument("project", help="After Effects project (.aep) file path")
    parser.add_argument("--model", default="base", choices=["tiny", "base", "small", "medium", "large"],
                         help="Whisper model size - bada model = zyada accurate, zyada slow (default: base)")
    parser.add_argument("--lang", default=None, help="Language code (e.g. hi, en) - default auto-detect")

    args = parser.parse_args()

    # Absolute paths banao - AE apne alag working directory se chalta hai,
    # isliye relative paths (jaise "test_project.aep") use nahi mil pate.
    video_path = os.path.abspath(args.video)
    project_path = os.path.abspath(args.project)

    if not os.path.exists(video_path):
        print(f"ERROR: Video file nahi mili: {video_path}")
        return
    if not os.path.exists(project_path):
        print(f"ERROR: AE project file nahi mili: {project_path}")
        return

    work_dir = tempfile.mkdtemp(prefix="autocaption_")
    wav_path = os.path.join(work_dir, "audio.wav")
    json_path = os.path.join(work_dir, "captions.json")

    extract_audio(video_path, wav_path)
    result = transcribe_with_whisper(wav_path, model_size=args.model, language=args.lang)
    build_ae_json(result, json_path)
    patched_jsx = patch_jsx_config(AE_JSX_SCRIPT, json_path)
    run_after_effects(project_path, patched_jsx)

    print("\nDone! Agar AE khud nahi chala to manually is file ko Run Script File se chalao:")
    print(f"  {patched_jsx}")


if __name__ == "__main__":
    main()
