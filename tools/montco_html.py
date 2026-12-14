"""Parse a Montgomery County (MCOPH) "Inspection Report for Food Establishments"
HTML page into the same report shape the PDF parser produces.

The page is a stack of fixed-width tables. Labels are <h5>/<h3>/<h4> text;
values sit beside or under them. Item compliance status is the one status
<span> drawn with a border (a circle); COS and R are "X" cells.
"""

from __future__ import annotations

import copy
import re
from pathlib import Path

from bs4 import BeautifulSoup

TEMPLATE = "montco56"
CODE_RE = re.compile(r"^\s*\d{1,2}-\d{3}")  # food code section, e.g. 3-501.17
STATUS_WORDS = {"IN": "In", "OUT": "Out", "N/A": "N/A", "N/O": "N/O"}


def _text(node) -> str:
    return re.sub(r"\s+", " ", node.get_text(" ") if node else "").replace("\xa0", " ").strip()


def _br_text(node) -> str:
    """Text as the browser lays it out: whitespace (source newlines included)
    collapses to one space and only <br> breaks a line ("\n")."""
    if node is None:
        return ""
    node = copy.copy(node)  # don't alter the caller's tree
    for br in node.find_all("br"):
        br.replace_with("\x00")
    text = re.sub(r"\s+", " ", node.get_text())
    return "\n".join(line.strip() for line in text.split("\x00")).strip("\n ")


def _lines(node) -> list[str]:
    return [p for p in _br_text(node).split("\n") if p]


def _paragraphs(node) -> list[str]:
    """Paragraphs separated by blank lines (<br><br>); single <br> kept as \n."""
    return [p.strip("\n") for p in re.split(r"\n\s*\n", _br_text(node)) if p.strip()]


def _label(soup, label: str):
    return soup.find(lambda t: t.name in ("h5", "h4", "h3") and _text(t).rstrip(":") == label)


def _value(soup, label: str) -> str:
    """Value for a label: text in the label's own cell after the label, or the next cell."""
    h = _label(soup, label)
    if not h:
        return ""
    td = h.find_parent("td")
    own = _text(td)
    own = own[len(_text(h)):].strip() if own.startswith(_text(h)) else own
    if own:
        return own
    nxt = td.find_next_sibling("td")
    return _text(nxt) if nxt is not None and not nxt.find(["h5", "h4", "h3"]) else ""


def is_montco_report(html: str) -> bool:
    return "INSPECTION REPORT FOR FOOD ESTABLISHMENTS" in html and "Office of Public Health" in html


def parse_items(soup) -> tuple[dict, list]:
    """Return ({num: status}, layout) where layout is [(section, [(num, text, allowed)])]."""
    items, layout = {}, []
    section = None
    for tr in soup.find_all("tr"):
        tds = tr.find_all("td", recursive=False)
        if len(tds) == 1 and tds[0].get("colspan") == "8":
            h3 = tds[0].find("h3")
            if h3:
                section = _text(h3)
                layout.append([section, []])
            continue
        if len(tds) != 8:
            continue
        num = _text(tds[0])
        if not num.isdigit():
            continue
        allowed, chosen = [], None
        for td in tds[1:5]:
            span = td.find("span")
            word = _text(span)
            if word in STATUS_WORDS:
                allowed.append(STATUS_WORDS[word])
                if "border:solid" in (span.get("style") or "").replace(" ", ""):
                    chosen = STATUS_WORDS[word]
        cos = _text(tds[6]).upper() == "X"
        rep = _text(tds[7]).upper() == "X"
        status = ", ".join([chosen or "", "C" if cos else "", "R" if rep else ""]).strip(", ")
        status = re.sub(r"(,\s*)+", ", ", status)
        items[num] = status
        if not layout:
            layout.append([None, []])
        layout[-1][1].append((int(num), _text(tds[5]), allowed))
    return items, layout


def parse_sanitizer(soup) -> dict:
    out = {"heat": False, "heatTemp": "", "chemical": False, "chemicalType": "", "ph": "",
           "cfsmName": "", "cfsmNumber": "", "cfsmExp": ""}
    h = _label(soup, "Disinfectant/Sanitizer")
    if not h:
        return out
    td = h.find_parent("td")
    boxes = td.find_all("input")
    spans = td.find_all("span")
    if len(boxes) > 0:
        out["heat"] = boxes[0].has_attr("checked")
    if len(boxes) > 1:
        out["chemical"] = boxes[1].has_attr("checked")
    if len(spans) > 0:
        out["heatTemp"] = _text(spans[0])  # as typed, e.g. "181F"
    if len(spans) > 1:
        out["chemicalType"] = _text(spans[1])
    out["ph"] = _value(soup, "pH")
    for key, label in (("cfsmName", "CFSM Name"), ("cfsmNumber", "CFSM Number"), ("cfsmExp", "Exp. Date")):
        lab = _label(soup, label)
        span = lab.find_next_sibling("span") if lab else None
        out[key] = _text(span)
    return out


def parse_temps(soup) -> list[dict]:
    temps = []
    start = _label(soup, "TEMPERATURE OBSERVATIONS")
    if not start:
        return temps
    for table in start.find_all_next("table"):
        if table.find(lambda t: t.name == "h3" and "OBSERVATIONS AND CORRECTIVE" in _text(t)):
            break
        if table.find("h5"):  # column headings
            continue
        cells = [_text(td) for td in table.find_all("td")]
        for k in range(0, len(cells) - 1, 2):
            loc, temp = cells[k], cells[k + 1]
            if not loc and not temp:
                continue
            item, _, location = loc.partition("/")
            temps.append({"item": item.strip(), "location": location.strip(),
                          "temp": re.sub(r"\s*°F$", "", temp)})
    return temps


def parse_observations(soup) -> tuple[list, list]:
    violations, comments = [], []
    for td in soup.find_all("td", attrs={"bgcolor": "white"}):
        body = td.find_next_sibling("td", attrs={"bgcolor": "white"})
        if body is None:
            continue
        first = _text(td)
        if first == "Inspection Comments":
            comments += _paragraphs(body)
            continue
        if not first.isdigit():
            continue
        # "<code>: <title><br> <comment>"
        html = body.decode_contents()
        head, _, rest = html.partition("<br")
        rest = rest.split(">", 1)[1] if ">" in rest else rest
        head = _text(BeautifulSoup(head, "html.parser"))
        comment = _br_text(BeautifulSoup(rest, "html.parser"))
        code, _, title = head.partition(":")
        if not CODE_RE.match(code):
            # No code cited: the inspector typed the observation straight in.
            code, title = "", ""
            comment = "\n".join(p for p in (head, comment) if p)
        violations.append({"item": int(first), "code": code.strip(), "codeTitle": title.strip(),
                           "comment": comment, "correctBy": "", "repeat": ""})
    return violations, comments


def parse_montco_html(path: Path) -> dict:
    soup = BeautifulSoup(path.read_text(encoding="utf-8", errors="replace"), "html.parser")
    for t in soup(["script", "style"]):
        t.decompose()
    h4s = [_text(h) for h in soup.find_all("h4")]
    office_td = soup.find("td", attrs={"rowspan": "4"})
    items, layout = parse_items(soup)
    violations, comments = parse_observations(soup)
    report = {
        "source": path.name,
        "template": TEMPLATE,
        "agency": {
            "nameLines": h4s[:1],
            "continuationName": next((h for h in h4s[1:] if h != h4s[0]), h4s[0] if h4s else ""),
            "addressLines": _lines(office_td),
            "phone": "",
        },
        "facility": _value(soup, "Food Facility Name"),
        "address": _value(soup, "Address"),
        "municipality": _value(soup, "Municipality"),
        "owner": _value(soup, "Owner"),
        "licenseNumber": _value(soup, "License Number"),
        "licenseExpiration": _value(soup, "Expiration Date"),
        "inspDate": _value(soup, "Date of Inspection"),
        "inspReason": _value(soup, "Purpose of Inspection"),
        "timeIn": _value(soup, "Arrival Time"),
        "timeOut": _value(soup, "Departure Time"),
        "facilityClosure": _value(soup, "Facility Closure"),
        "reinspectionDate": _value(soup, "Re-inspection on or after"),
        "totalViolations": _value(soup, "Total Violations"),
        "riskViolations": _value(soup, "Risk Violations Count"),
        "items": items,
        "sanitizer": parse_sanitizer(soup),
        "temps": parse_temps(soup),
        "violations": violations,
        "comments": comments,
        "_layout": layout,
    }
    return report
