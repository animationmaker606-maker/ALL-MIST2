"""csv_summary: per-column summary of CSV text. Reads JSON {csv, delimiter} from stdin, prints JSON."""
import csv
import io
import json
import statistics
import sys

MAX_ROWS = 100000


def to_number(value):
    try:
        return float(value.replace(",", "")) if value.strip() else None
    except ValueError:
        return None


def main():
    data = json.load(sys.stdin)
    delimiter = data.get("delimiter", ",") or ","
    reader = csv.reader(io.StringIO(data.get("csv", "")), delimiter=delimiter)
    rows = []
    for i, row in enumerate(reader):
        if i > MAX_ROWS:
            break
        rows.append(row)
    if not rows:
        json.dump({"rows": 0, "columns": []}, sys.stdout)
        return
    header, body = rows[0], rows[1:]
    columns = []
    for idx, name in enumerate(header):
        values = [r[idx] for r in body if idx < len(r)]
        non_empty = [v for v in values if v.strip()]
        nums = [n for n in (to_number(v) for v in non_empty) if n is not None]
        col = {"name": name, "nonEmpty": len(non_empty), "missing": len(values) - len(non_empty), "unique": len(set(non_empty))}
        if non_empty and len(nums) == len(non_empty):
            col.update({"type": "number", "min": min(nums), "max": max(nums), "mean": round(statistics.fmean(nums), 4)})
        else:
            col["type"] = "text"
            col["sample"] = non_empty[:3]
        columns.append(col)
    json.dump({"rows": len(body), "columns": columns}, sys.stdout)


if __name__ == "__main__":
    main()
