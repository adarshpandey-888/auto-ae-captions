/*
 =====================================================================
  AUTO TRENDING CAPTIONS - After Effects ExtendScript
 =====================================================================
  Kya karta hai:
   - Ek .srt file import karke word-by-word "trending" style captions
     banata hai (jaise Reels/Shorts/TikTok me dikhte hain)
   - Har word ka apna keyframe-animated text layer banta hai
   - Scale-pop + highlight-color animation with current word
   - Kisi bhi language ke liye kaam karta hai (Unicode based) -
     bas font sahi set karo (CONFIG me neeche)

  Pipeline (important):
   1. Transcript kisi bhi tarike se banao:
      a) Whisper se: whisper audio.mp3 --output_format json
         (isme word-level timestamps already hote hain, best accuracy)
      b) Khud ka JSON banao is simple schema me:
         [
           { "word": "hello", "start": 0.12, "end": 0.45 },
           { "word": "world", "start": 0.45, "end": 0.90 }
         ]
      c) Ya .srt file bhi chalegi (word timing evenly distribute hogi)
   2. CONFIG.inputFormat "json" ya "srt" set karo, aur CONFIG.filePath
      me apni file ka path daalo
   3. Ye script AE me chalao (File > Scripts > Run Script File)
      Ya ExtendScript Toolkit / VS Code ExtendScript debugger se

  Requirement: Ek composition already open honi chahiye AE me.
 =====================================================================
*/

// ------------------------- CONFIG -------------------------
var CONFIG = {
    inputFormat: "json",                 // "json" ya "srt"
    filePath: "~/Desktop/captions.json", // apni JSON/SRT file ka path yaha daalo

    fontFamily: "Poppins-Bold",          // Latin ke liye. Devanagari ke liye "NotoSansDevanagari-Bold" try karo
    fontSize: 90,
    normalColor: [1, 1, 1],              // white [R,G,B] 0-1 range me
    highlightColor: [1, 0.85, 0.1],      // yellow highlight - current word

    strokeColor: [0, 0, 0],
    strokeWidth: 8,

    position: [960, 1600],               // 1080x1920 vertical video ke hisaab se (x,y)
    maxWordsPerLine: 4,                  // ek time pe kitne words screen pe dikhein

    popScale: 1.25,                      // pop-in animation scale
    popDuration: 0.12,                   // seconds

    justify: "CENTER"                    // CENTER / LEFT / RIGHT
};
// ------------------------------------------------------------


function parseSRT(content) {
    // Normalize line endings
    content = content.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var blocks = content.split(/\n\s*\n/);
    var entries = [];

    for (var i = 0; i < blocks.length; i++) {
        var lines = blocks[i].split("\n");
        if (lines.length < 2) continue;

        var idx = 0;
        // first line might be a numeric index - skip it
        if (/^\d+$/.test(lines[0].replace(/[^\d]/g, "")) && lines.length > 1) idx = 1;

        var timeLine = lines[idx];
        var m = timeLine.match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
        if (!m) continue;

        var start = (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000;
        var end   = (+m[5]) * 3600 + (+m[6]) * 60 + (+m[7]) + (+m[8]) / 1000;

        var textLines = lines.slice(idx + 1);
        var text = textLines.join(" ").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
        if (!text) continue;

        entries.push({ start: start, end: end, text: text });
    }
    return entries;
}

function splitIntoWords(entry) {
    // Distribute an SRT block's duration evenly across its words
    var words = entry.text.split(" ");
    var dur = entry.end - entry.start;
    var perWord = dur / words.length;
    var out = [];
    for (var i = 0; i < words.length; i++) {
        out.push({
            word: words[i],
            start: entry.start + i * perWord,
            end: entry.start + (i + 1) * perWord
        });
    }
    return out;
}

function readFile(path) {
    var f = new File(path);
    if (!f.exists) {
        alert("File nahi mili: " + path);
        return null;
    }
    f.encoding = "UTF-8";
    f.open("r");
    var content = f.read();
    f.close();
    return content;
}

// Minimal JSON.parse fallback - ExtendScript's engine is old and
// window.JSON may not always be reliable, so use it if present,
// else use a safe eval-based parse (content is our own trusted file).
function parseJSONSafe(content) {
    if (typeof JSON !== "undefined" && JSON.parse) {
        try { return JSON.parse(content); } catch (e) { /* fall through */ }
    }
    try {
        return eval("(" + content + ")");
    } catch (e2) {
        alert("JSON parse fail hua: " + e2.toString());
        return null;
    }
}

// Accepts:
//  1) Custom flat word array: [{word,start,end}, ...]
//  2) Whisper verbose_json: {segments:[{words:[{word,start,end}, ...]}, ...]}
function normalizeJSONWords(data) {
    var words = [];

    if (data && data.segments) {
        // Whisper verbose_json format
        for (var s = 0; s < data.segments.length; s++) {
            var seg = data.segments[s];
            if (seg.words) {
                for (var w = 0; w < seg.words.length; w++) {
                    var ww = seg.words[w];
                    var text = (ww.word || ww.text || "").replace(/^\s+|\s+$/g, "");
                    if (!text) continue;
                    words.push({ word: text, start: ww.start, end: ww.end });
                }
            } else if (seg.text) {
                // No word-level data in this segment - fall back to even split
                var fakeEntry = { start: seg.start, end: seg.end, text: seg.text };
                var split = splitIntoWords(fakeEntry);
                words = words.concat(split);
            }
        }
    } else if (data && data.length !== undefined) {
        // Custom flat array format
        for (var i = 0; i < data.length; i++) {
            var item = data[i];
            var w2 = (item.word || item.text || "").replace(/^\s+|\s+$/g, "");
            if (!w2) continue;
            words.push({ word: w2, start: item.start, end: item.end });
        }
    }

    return words;
}

function createCaptionLayer(comp, wordObj, groupIndex) {
    var layer = comp.layers.addText(wordObj.word);
    layer.name = "CAP_" + groupIndex + "_" + wordObj.word;

    var textProp = layer.property("Source Text");
    var textDocument = textProp.value;

    textDocument.font = CONFIG.fontFamily;
    textDocument.fontSize = CONFIG.fontSize;
    textDocument.fillColor = CONFIG.highlightColor; // current word = highlighted
    textDocument.strokeColor = CONFIG.strokeColor;
    textDocument.strokeWidth = CONFIG.strokeWidth;
    textDocument.applyStroke = true;
    textDocument.applyFill = true;
    textDocument.strokeOverFill = false;

    if (CONFIG.justify === "CENTER") textDocument.justification = ParagraphJustification.CENTER_JUSTIFY;
    else if (CONFIG.justify === "LEFT") textDocument.justification = ParagraphJustification.LEFT_JUSTIFY;
    else textDocument.justification = ParagraphJustification.RIGHT_JUSTIFY;

    textProp.setValue(textDocument);

    layer.position.setValue(CONFIG.position);
    layer.anchorPoint.setValue([0, 0]);

    // Timing: layer only visible during its word's window
    layer.startTime = wordObj.start;
    layer.inPoint = wordObj.start;
    layer.outPoint = wordObj.end;

    // Pop-in scale animation (trending bounce effect)
    var scaleProp = layer.transform.scale;
    var t0 = wordObj.start;
    var t1 = wordObj.start + CONFIG.popDuration;

    scaleProp.setValueAtTime(t0, [10, 10]);
    scaleProp.setValueAtTime(t1, [CONFIG.popScale * 100, CONFIG.popScale * 100]);
    scaleProp.setValueAtTime(t1 + CONFIG.popDuration, [100, 100]);

    // Ease the keyframes for smooth pop
    for (var k = 1; k <= scaleProp.numKeys; k++) {
        scaleProp.setInterpolationTypeAtKey(k, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
    }

    return layer;
}

function main() {
    var comp = app.project.activeItem;
    if (!comp || !(comp instanceof CompItem)) {
        alert("Pehle ek composition open/select karo AE me.");
        return;
    }

    var content = readFile(CONFIG.filePath);
    if (!content) return;

    var allWords = [];

    if (CONFIG.inputFormat === "json") {
        var data = parseJSONSafe(content);
        if (!data) return;
        allWords = normalizeJSONWords(data);
        if (allWords.length === 0) {
            alert("JSON me koi valid word entry nahi mili. Schema check karo.");
            return;
        }
    } else {
        var entries = parseSRT(content);
        if (entries.length === 0) {
            alert("SRT file me koi valid caption entry nahi mili.");
            return;
        }
        for (var i = 0; i < entries.length; i++) {
            allWords = allWords.concat(splitIntoWords(entries[i]));
        }
    }

    app.beginUndoGroup("Auto Trending Captions");

    for (var w = 0; w < allWords.length; w++) {
        createCaptionLayer(comp, allWords[w], w);
    }

    app.endUndoGroup();
    alert("Done! " + allWords.length + " word captions add ho gaye comp me.");
}

main();
