"""text_stats: word/line/character statistics. Reads JSON {text, topN} from stdin, prints JSON."""
import json
import re
import sys
from collections import Counter


def main():
    data = json.load(sys.stdin)
    text = data.get("text", "")
    top_n = int(data.get("topN", 10))
    words = re.findall(r"[^\W_]+(?:['’-][^\W_]+)*", text, flags=re.UNICODE)
    lowered = [w.lower() for w in words]
    sentences = [s for s in re.split(r"[.!?]+(?:\s|$)", text) if s.strip()]
    counts = Counter(w for w in lowered if len(w) > 2)
    result = {
        "characters": len(text),
        "words": len(words),
        "lines": len(text.splitlines()) if text else 0,
        "sentences": len(sentences),
        "uniqueWords": len(set(lowered)),
        "avgWordLength": round(sum(len(w) for w in words) / len(words), 2) if words else 0,
        "readingTimeMinutes": round(len(words) / 200, 2),
        "topWords": [{"word": w, "count": c} for w, c in counts.most_common(top_n)],
    }
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
