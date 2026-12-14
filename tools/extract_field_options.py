#!/usr/bin/env python3
"""Mine sample inspection report PDFs for the most common value of every field.

Usage:
    pip install -r tools/requirements.txt
    python tools/extract_field_options.py [sample-data] [generator/field-options.js]

Reads every PDF in the sample folder (byte-identical duplicates are skipped),
parses each report into structured fields, then writes a JS file that the
generator page loads (window.FIELD_OPTIONS). Each option list is sorted by how
often the value appeared, most common first.

Saved Montgomery County HTML report pages anywhere under the sample folder are
read too. Only Montgomery County suggestions are published by default (pass
--all-forms for the PDA and Chester ones), and values that look like personal
information (names, emails, non-office phone numbers) are left out; pass
--show-removed to review them. See tools/pii.py.

Pass --dump-json DIR to also write one parsed JSON file per report, which is
handy for checking the parser or loading a real report into the generator.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

import pdfplumber

sys.path.insert(0, str(Path(__file__).resolve().parent))
from montco_html import is_montco_report, parse_montco_html  # noqa: E402
from pii import office_phones, pii_reason  # noqa: E402

STATUS_RE = re.compile(r"^(In|Out|N/O|N/A|Ex)(,\s*[CR])*$", re.I)
ITEM_RE = re.compile(r"^(\d{1,2})\.\s*(.*)$", re.S)

# Fields that are unique to one facility. Suggesting other facilities' values
# for these would be noise, so they are parsed (for --dump-json) but not
# turned into dropdown options.
FACILITY_SPECIFIC = {
    "facility", "facilityId", "owner", "address", "phone", "inspId",
    "personInCharge", "personInChargeSignature",
}


# ---------------------------------------------------------------- cleaning

def clean_cell(text: str | None) -> str:
    """Join a wrapped table cell into one line and drop watermark letters.

    The diagonal "Unofficial Copy" watermark leaks into cells as lines holding
    a single character, e.g. 'y\\nWalk-In Cooler'.
    """
    if not text:
        return ""
    lines = [ln.strip() for ln in text.split("\n")]
    lines = [ln for ln in lines if len(ln) > 1 or ln.isdigit()]
    out = ""
    for ln in lines:
        if not out:
            out = ln
        elif out.endswith("-"):
            out += ln
        else:
            out += " " + ln
    return re.sub(r"\s+", " ", out).strip()


def clean_paragraphs(text: str | None) -> list[str]:
    """Split a comment block into sentences/paragraphs, re-joining wrapped lines."""
    if not text:
        return []
    lines = [ln.strip() for ln in text.split("\n")]
    lines = [ln for ln in lines if len(ln) > 1]
    paras, cur = [], ""
    for ln in lines:
        starts_new = bool(re.match(r"^(\*|-|•|\d+\.)\s", ln)) or ln.endswith(":")
        if cur and (starts_new or re.search(r"[.!?:)]$", cur)):
            paras.append(cur)
            cur = ln
        else:
            cur = f"{cur} {ln}".strip()
    if cur:
        paras.append(cur)
    return [re.sub(r"\s+", " ", p) for p in paras]


def norm_status(s: str) -> str:
    parts = [p.strip() for p in s.split(",")]
    base = {"in": "In", "out": "Out", "n/o": "N/O", "n/a": "N/A", "ex": "Ex"}[parts[0].lower()]
    flags = sorted({p.upper() for p in parts[1:]})
    return ", ".join([base] + flags)


# ---------------------------------------------------------------- parsing

def parse_agency(page) -> dict:
    """Agency block: name lines (left/centre) and address lines (right)."""
    title = page.search("Retail Food Facility Inspection Report")
    bottom = title[0]["top"] if title else 110
    header = page.crop((0, 0, page.width, bottom))
    split_x = page.width * 0.68
    words = header.extract_words(keep_blank_chars=True, use_text_flow=True)

    def lines(ws):
        rows = defaultdict(list)
        for w in ws:
            rows[round(w["top"])].append(w)
        out = []
        for top in sorted(rows):
            text = " ".join(w["text"] for w in sorted(rows[top], key=lambda w: w["x0"]))
            text = re.sub(r"\s+", " ", text).strip()
            if text:
                out.append(text)
        return out

    # The PDA logo carries the words "Pennsylvania / Department of Agriculture"
    # at the far left; skip that, keep the centred agency block.
    logo_edge = page.width * 0.25
    left = [w for w in words if logo_edge <= w["x0"] < split_x]
    right = [w for w in words if w["x0"] >= split_x]
    name_lines = [ln for ln in lines(left) if not ln.startswith("Retail Food Facility")]
    addr_lines = lines(right)
    if not addr_lines:
        # Borough headers put everything in one centred column:
        # name, street, city, phone.
        addr_lines = name_lines[1:]
        name_lines = name_lines[:1]
    phone = ""
    if addr_lines and re.fullmatch(r"[\d\-() ]{10,}", addr_lines[-1]):
        phone = addr_lines.pop()
    return {"nameLines": name_lines, "addressLines": addr_lines, "phone": phone}


HEADER_FIELDS = [
    ("facility", r"Facility:\s*(.*?)\s*Facility ID:"),
    ("facilityId", r"Facility ID:\s*(\d+)"),
    ("owner", r"Owner:\s*(.*?)\s*(?:Insp\. Date:|\n)"),
    ("address", r"Address:\s*(.*?)\s*(?:Insp\. Reason:|\n)"),
    ("cityState", r"City/State:\s*(.*?)\s*(?:No\. of Risk|\n)"),
    ("zip", r"Zip:\s*(\S*)"),
    ("county", r"County:\s*(.*?)\s*Region:"),
    ("region", r"Region:\s*(.*?)\s*(?:No\. of Repeat|\n)"),
    ("phone", r"Phone:[ \t]*(.*?)[ \t]*(?:Overall Compliance:|\n)"),
    ("inspId", r"Insp\. ID:\s*(\d+)"),
    ("inspDate", r"Insp\. Date:\s*(\S+)"),
    ("inspReason", r"Insp\. Reason:\s*(.*?)\s*(?:\n|City/State:|$)"),
    ("riskFactors", r"No\. of Risk Factors:\s*(\d+)"),
    ("repeatRiskFactors", r"No\. of Repeat Risk Factors:\s*(\d+)"),
    ("overallCompliance", r"Overall Compliance:\s*(IN|OUT)"),
]


def parse_header(text: str) -> dict:
    out = {}
    for key, pat in HEADER_FIELDS:
        m = re.search(pat, text)
        out[key] = m.group(1).strip() if m else ""
    return out


def parse_items(table) -> dict:
    """Item number -> status, from the page-1 grid."""
    items = {}
    for row in table:
        cells = list(row)
        i = 0
        while i < len(cells):
            cell = clean_cell(cells[i])
            m = ITEM_RE.match(cell)
            if m:
                num = int(m.group(1))
                for j in range(i + 1, min(i + 7, len(cells))):
                    st = clean_cell(cells[j])
                    if st and STATUS_RE.match(st):
                        items[num] = norm_status(st)
                        i = j
                        break
            i += 1
    return items


def parse_signoff(table) -> dict:
    for idx, row in enumerate(table):
        if row and clean_cell(row[0]) == "Visit Date" and idx + 1 < len(table):
            vals = [clean_cell(c) for c in table[idx + 1] if c is not None]
            keys = ["visitDate", "personInCharge", "personInChargeSignature", "picSigDate",
                    "inspector", "inspectorSignature", "inspectorSigDate", "timeIn", "timeOut"]
            if len(vals) == 9:
                return dict(zip(keys, vals))
            # Blank signature cells are sometimes dropped; fall back to the
            # fields that are reliably present.
            dates = [v for v in vals if re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}", v)]
            times = [v for v in vals if re.fullmatch(r"\d{1,2}:\d{2} [AP]M", v)]
            names = [v for v in vals if v not in dates and v not in times]
            return {
                "visitDate": dates[0] if dates else "",
                "personInCharge": names[0] if names else "",
                "inspector": names[1] if len(names) > 1 else "",
                "timeIn": times[0] if times else "",
                "timeOut": times[1] if len(times) > 1 else "",
            }
    return {}


def parse_temps(table) -> list[dict]:
    temps = []
    for row in table[2:]:
        cells = [clean_cell(c) for c in row]
        for k in range(0, len(cells) - 2, 3):
            item, loc, temp = cells[k:k + 3]
            temp = re.sub(r"°F?$", "", temp).strip()
            if item or loc or temp:
                temps.append({"item": item, "location": loc, "temp": temp})
    return temps


def parse_violations(table) -> list[dict]:
    out = []
    for row in table:
        cells = [clean_cell(c) for c in row]
        if len(cells) < 5 or not re.fullmatch(r"\d{1,2}\.?", cells[0] or ""):
            continue
        out.append({
            "item": int(cells[0].rstrip(".")),
            "code": cells[1],
            "comment": cells[2],
            "correctBy": cells[3],
            "repeat": cells[4],
        })
    return out


def without_watermark(page):
    """The diagonal "Unofficial Copy" watermark is made of rotated glyphs."""
    return page.filter(lambda o: o.get("object_type") != "char" or o.get("upright", True))


def parse_report(path: Path) -> dict:
    with pdfplumber.open(path) as pdf:
        pages = [without_watermark(p) for p in pdf.pages]
        p1 = pages[0]
        report = {"source": path.name, "agency": parse_agency(p1)}
        report.update(parse_header(p1.extract_text() or ""))
        report["items"], report["temps"], report["violations"], report["comments"] = {}, [], [], []
        for page in pages:
            for table in page.extract_tables():
                head = clean_cell(table[0][0]) if table and table[0] else ""
                if "FOODBORNE ILLNESS" in head:
                    report["items"].update(parse_items(table))
                    report.update(parse_signoff(table))
                elif head.startswith("TEMPERATURE OBSERVATIONS"):
                    report["temps"] += parse_temps(table)
                elif head.startswith("OBSERVATIONS AND CORRECTIVE ACTIONS"):
                    report["violations"] += parse_violations(table)
                elif head.startswith("PUBLISHED COMMENTS"):
                    for row in table[1:]:
                        for c in row:
                            report["comments"] += clean_paragraphs(c)
    report["template"] = "standard57" if 57 in report["items"] else "chester55"
    report["items"] = {str(k): v for k, v in sorted(report["items"].items())}
    return report


# ---------------------------------------------------------------- options

def ranked(counter: Counter, limit: int | None = None) -> list[str]:
    vals = [v for v, _ in sorted(counter.items(), key=lambda kv: (-kv[1], str(kv[0]))) if v != ""]
    return vals[:limit] if limit else vals


def build_options(reports: list[dict], removed: list | None = None) -> dict:
    """removed: if given, collects (list name, reason, text) for every value
    left out because it looks like personal information."""
    fields = defaultdict(Counter)
    item_status = defaultdict(lambda: defaultdict(Counter))  # template -> item -> status
    viol_codes = defaultdict(Counter)       # item -> code
    viol_comments = defaultdict(Counter)    # item -> comment
    agencies = {}
    agency_count = Counter()

    code_titles = defaultdict(Counter)      # code -> title (Montgomery County prints both)

    # Free text is published as suggestions, so anything that looks personal
    # (a person's name, an email, a phone number other than a health office's
    # public line) is left out. See tools/pii.py.
    allowed_phones = office_phones(r["agency"] for r in reports)

    def public(list_name: str, text: str) -> bool:
        reason = pii_reason(text, allowed_phones)
        if reason and removed is not None:
            removed.append((list_name, reason, text))
        return reason is None

    for r in reports:
        a = r["agency"]
        montco = r["template"] == "montco56"
        # Montgomery County lists for a field live under "montco56.<field>" so
        # its vocabulary (e.g. "Routine" vs "Regular") stays separate.
        pre = "montco56." if montco else ""
        # Each Montgomery County health center is its own preset.
        key = " | ".join(a["nameLines"] + (a["addressLines"][:1] if montco else []))
        agencies[key] = {**a, "template": r["template"]}
        agency_count[key] += 1
        # Not "inspector": those are people's names.
        for k in ("cityState", "zip", "county", "region", "inspReason", "overallCompliance",
                  "timeIn", "timeOut", "municipality", "facilityClosure"):
            if k not in FACILITY_SPECIFIC and r.get(k):
                fields[pre + k][r[k]] += 1
        san = r.get("sanitizer") or {}
        for k in ("heatTemp", "chemicalType", "ph"):
            if san.get(k):
                fields[pre + k][san[k]] += 1
        for num, st in r["items"].items():
            item_status[r["template"]][num][st] += 1
        for t in r["temps"]:
            if public(pre + "tempItem", t["item"]):
                fields[pre + "tempItem"][t["item"]] += 1
            if public(pre + "tempLocation", t["location"]):
                fields[pre + "tempLocation"][t["location"]] += 1
            fields[pre + "tempValue"][t["temp"]] += 1
        for v in r["violations"]:
            key_ = f'{r["template"]}:{v["item"]}'
            viol_codes[key_][v["code"]] += 1
            if public(f"violation comment {key_}", v["comment"]):
                viol_comments[key_][v["comment"]] += 1
            fields[pre + "violationCode"][v["code"]] += 1
            if v.get("codeTitle"):
                code_titles[v["code"]][v["codeTitle"]] += 1
        for c in r["comments"]:
            for sentence in re.split(r"(?<=[.!?])\s+(?=[A-Z*(])", c):
                if public(pre + "publishedComment", sentence.strip()):
                    fields[pre + "publishedComment"][sentence.strip()] += 1

    return {
        "generatedFrom": len(reports),
        "agencies": [agencies[k] for k in ranked(agency_count)],
        "fields": {k: ranked(c) for k, c in sorted(fields.items())},
        "itemStatusDefaults": {
            tpl: {
                num: next((v for v in ranked(c) if not v.startswith("Out")), "In")
                for num, c in items.items()
            }
            for tpl, items in item_status.items()
        },
        "violationsByItem": {
            k: {"codes": ranked(viol_codes[k]), "comments": ranked(viol_comments[k])}
            for k in sorted(viol_codes)
        },
        "codeTitles": {code: ranked(t)[0] for code, t in sorted(code_titles.items())},
    }


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("samples", nargs="?", type=Path, default=root / "sample-data")
    ap.add_argument("out", nargs="?", type=Path, default=root / "generator" / "field-options.js")
    ap.add_argument("--dump-json", type=Path, help="also write each parsed report as JSON here")
    ap.add_argument("--all-forms", action="store_true",
                    help="also publish suggestions from the PDA and Chester PDFs (default: Montgomery County only)")
    ap.add_argument("--show-removed", action="store_true",
                    help="list every value left out as possible personal information")
    args = ap.parse_args()

    seen, reports = set(), []
    for pdf in sorted(args.samples.glob("*.pdf")):
        digest = hashlib.md5(pdf.read_bytes()).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        try:
            reports.append(parse_report(pdf))
        except Exception as e:  # keep going; one odd PDF shouldn't block the rest
            print(f"skip {pdf.name}: {e}", file=sys.stderr)

    # Saved HTML report pages (any folder under the samples dir). Only
    # Montgomery County food establishment reports are understood so far;
    # other HTML (blank pages, pool inspections) is skipped quietly.
    html_skipped = 0
    for page in sorted(args.samples.rglob("*.html")):
        raw = page.read_bytes()
        digest = hashlib.md5(raw).hexdigest()
        if digest in seen:
            continue
        seen.add(digest)
        if not is_montco_report(raw.decode("utf-8", errors="replace")):
            html_skipped += 1
            continue
        try:
            r = parse_montco_html(page)
            r.pop("_layout", None)
            reports.append(r)
        except Exception as e:
            print(f"skip {page.name}: {e}", file=sys.stderr)
    if html_skipped:
        print(f"ignored {html_skipped} HTML pages that are not food establishment reports")

    if not reports:
        print(f"no reports found in {args.samples}", file=sys.stderr)
        return 1

    if args.dump_json:
        args.dump_json.mkdir(parents=True, exist_ok=True)
        for r in reports:
            (args.dump_json / (Path(r["source"]).stem + ".json")).write_text(json.dumps(r, indent=2))

    # The site only offers the Montgomery County form for now, so only its
    # suggestions are published unless --all-forms is given.
    published = reports if args.all_forms else [r for r in reports if r["template"] == "montco56"]
    removed: list = []
    options = build_options(published, removed)
    print(f"publishing suggestions from {len(published)} of {len(reports)} reports"
          f"{'' if args.all_forms else ' (Montgomery County only; --all-forms for the rest)'}")
    print(f"left out {len(removed)} values that look like personal information"
          f"{' (listed below)' if args.show_removed else ' (--show-removed to list them)'}")
    if args.show_removed:
        for list_name, reason, text in removed:
            print(f"  [{list_name}] {reason}: {text[:160]}")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        "// Generated by tools/extract_field_options.py. Do not edit by hand; re-run the script.\n"
        "window.FIELD_OPTIONS = " + json.dumps(options, indent=2, ensure_ascii=False) + ";\n"
    )
    print(f"parsed {len(reports)} unique reports -> {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
