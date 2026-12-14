"""Spot personal information in free text before it becomes a suggestion.

The suggestion lists are published with the site, so any comment that names a
person, or carries an email address or a phone number that isn't a health
office's public line, is left out. Detection is deliberately broad: a false
alarm only costs one suggestion, while a miss publishes someone's name.
"""
from __future__ import annotations

import re

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"\(?\b\d{3}\)?[-. ]?\d{3}[-. ]\d{4}\b")

# A role or courtesy title followed by a capitalised word:
# "manager Charles", "PIC ~ Hman", "person in charge, Aaron", "Mr. Smith",
# "spoke to manager Frank".
_ROLE = (r"manager|owner|operator|chef|cook|supervisor|employee|staff member|"
         r"PIC|person[- ]in[- ]charge|spoke (?:to|with)|named|contact(?:ed)?|per")
ROLE_NAME = re.compile(
    rf"\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z]"
    rf"|\b(?i:{_ROLE})\b[\s,:~\-]+(?:[a-z]+\s+){{0,2}}[A-Z][a-z]+",
)

# Two capitalised words in the middle of a sentence ("... with Allison
# Pisano ..."). Catches place and business names too; those are dropped as well.
NAME_PAIR = re.compile(r"(?<=[a-z0-9,;:)]\s)[A-Z][a-z]+\s+[A-Z][a-z]+\b")


# Capitalised words in these reports that are equipment, places or form terms,
# never people. A match made only of these words is not treated as a name.
NOT_NAMES = {
    "Advisory", "Area", "Back", "Bakery", "Bar", "Basement", "Box", "Boy", "Case", "Ceiling",
    "Certificate", "Certification", "Certified", "Chest", "Cold", "Common", "Cooler", "Counter",
    "County", "Deli", "Department", "Dish", "Display", "Door", "Drawer", "Dry", "Fahrenheit",
    "Fire", "Floor", "Food", "Freezer", "Front", "Fryer", "Grill", "Hand", "Health", "Holding",
    "Hood", "Hot", "Ice", "Inspection", "Kitchen", "License", "Line", "Machine", "Main",
    "Manager", "Marshal", "Marshall", "Name", "Norristown", "Office", "Oven", "Permit", "Plan",
    "Pottstown", "Prep", "Public", "Reach", "Refrigerator", "Restroom", "Review", "Room",
    "Safety", "Sanitation", "Sink", "Soup", "Station", "Storage", "Table", "Tall", "Top",
    "Township", "Twp", "Under", "Unit", "Walk", "Wall", "Water",
    # equipment, menu items and places seen in the Montgomery County reports
    "Bain", "Beverage", "Cart", "Condiment", "Consumer", "Cream", "Degrees", "Dessert",
    "Domestic", "Down", "Establishment", "Foods", "Go", "Grab", "Handling", "Hole", "Italian",
    "Kale", "Lentil", "Lower", "Marie", "Meat", "Montgomery", "Moreland", "Retail", "Rx",
    "Safe", "Salad", "Server", "Style", "Treasurer", "Upper", "Wedding",
}


def _is_name(words: str) -> bool:
    return not all(w in NOT_NAMES for w in re.findall(r"[A-Z][a-z]+", words))


def _digits(s: str) -> str:
    return re.sub(r"\D", "", s)


def pii_reason(text: str, allowed_phones: set[str] = frozenset()) -> str | None:
    """Why the text looks personal, or None if it looks safe to publish.

    allowed_phones: digits-only numbers that may appear (public office lines).
    """
    if EMAIL.search(text):
        return "email"
    for m in PHONE.finditer(text):
        if _digits(m.group()) not in allowed_phones:
            return "phone"
    for m in ROLE_NAME.finditer(text):
        # Only the capitalised word after the role counts ("Manager" in
        # "Food Manager Certificate" is the role itself, not a name).
        tail = re.findall(r"[A-Z][a-z]+", m.group())[-1:]
        if m.group().startswith(("Mr", "Mrs", "Ms", "Miss", "Dr")) or _is_name(" ".join(tail)):
            return f"name after role: {m.group()!r}"
    for m in NAME_PAIR.finditer(text):
        if _is_name(m.group()):
            return f"capitalised pair: {m.group()!r}"
    return None


def office_phones(agencies) -> set[str]:
    """Digits of every phone/fax number printed in the agencies' office blocks."""
    out = set()
    for a in agencies:
        for line in [*a.get("addressLines", []), a.get("phone", "")]:
            out.update(_digits(m.group()) for m in PHONE.finditer(line or ""))
    return out
