```markdown
# Auto AE Captions 🎬

Video daalo, trending word-by-word animated captions **automatically** After Effects me generate ho jayenge — koi bhi language me, bina manual transcription ke.

## Kya karta hai

```
video.mp4 → audio extract (ffmpeg) → transcription (Whisper) → JSON → After Effects (auto captions)
```

- Speech-to-text: [OpenAI Whisper](https://github.com/openai/whisper) — 90+ languages, word-level timestamps
- Har word apna alag animated text layer — pop-scale animation + highlight color (Reels/Shorts style)
- Ek hi command (ya drag-drop) se poora pipeline chalta hai
- Kisi bhi language ke liye kaam karta hai (Unicode-based)

## Requirements

- Windows (Mac partial support — manual script run karna padega)
- [Python 3.9+](https://python.org)
- [FFmpeg](https://ffmpeg.org/download.html)
- Adobe After Effects
- Whisper: `pip install -U openai-whisper`

## Setup

1. Ye repo clone/download karo
2. FFmpeg install karke PATH me add karo — verify: `ffmpeg -version`
3. Whisper install karo: `python -m pip install -U openai-whisper`
4. `auto_caption_pipeline.py` file me ye paths apne system ke hisaab se update karo:
   - `AFTEREFFECTS_PATH_WINDOWS` — apne AE install ka exact path
   - `WHISPER_MODEL_CACHE_DIR` — model weights kaha save hongi
5. `generate_captions.bat` me `PROJECT_PATH` apne `.aep` file ka path daalo

## Usage

**Option 1 — Drag & Drop (sabse easy):**
Apni video file ko `generate_captions.bat` ke upar drag-drop karo. Ye khud AE band karega, pipeline chalayega, aur AE khud khulke captions add kar dega.

**Option 2 — Manual command:**
```bash
python auto_caption_pipeline.py "video.mp4" "project.aep"

# Options:
python auto_caption_pipeline.py "video.mp4" "project.aep" --model small --lang hi
```

| Flag | Description |
|------|-------------|
| `--model` | Whisper model size: `tiny`, `base`, `small`, `medium`, `large` (bada = accurate but slow) |
| `--lang` | Language code jaise `hi`, `en` — na diya to auto-detect hoga |

**Note:** Agar AE already open hai to shayad script khud trigger na ho (Windows limitation) — us case me `.jsx` file jo Temp folder me print hui hai, use `File > Scripts > Run Script File` se manually chala do.

## Caption Style Customize Karna

`auto_trending_captions.jsx` ke `CONFIG` object me ye change kar sakte ho:

```javascript
fontFamily: "Poppins-Bold",     // Devanagari ke liye NotoSansDevanagari-Bold
fontSize: 90,
highlightColor: [1, 0.85, 0.1], // current word ka color
popScale: 1.25,                 // bounce animation intensity
```

## Files

| File | Kaam |
|------|------|
| `auto_caption_pipeline.py` | Main pipeline — audio extract, transcribe, JSON banana, AE trigger karna |
| `auto_trending_captions.jsx` | AE script jo JSON padhke animated caption layers banata hai |
| `generate_captions.bat` | One-click drag-drop wrapper (Windows) |

## Known Limitations

- Ek fixed AE project/composition ke liye setup hai — multiple videos ke liye alag comps chahiye to project structure adjust karna padega
- Mac pe full auto-trigger nahi hota, ek manual click lagta hai
- Whisper transcription ki accuracy background noise/accent pe depend karti hai — `--model small/medium` try karo agar accuracy kam lage

## License

Personal/educational use ke liye bana hai.
```
