"""Parsers for the public USOSweb Mathematics Institute pages."""

import re
from html import unescape
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlencode, urljoin, urlparse


def _clean(value):
    value = unescape(re.sub(r"<[^>]*>", " ", value or ""))
    return " ".join(value.split())


def _text_from_fragment(value):
    return _clean(value)


class _PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.nav_count = None
        self.next_page = None
        self.rows = []
        self.row = None
        self.link = None
        self.frames = []
        self.frame = None
        self.heading = None
        self.definition_key = None
        self.pending_definition_key = None
        self.definition_value = None
        self.definitions = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "table-nav-bar" and self.nav_count is None:
            try:
                self.nav_count = int(attrs.get("elements-count", ""))
            except ValueError:
                self.nav_count = None
            self.next_page = attrs.get("next-page-url")
        if tag == "tr":
            if self.row is not None:
                self.rows.append(self.row)
            self.row = {"text": [], "links": []}
        if tag == "a" and self.row is not None:
            self.link = {"href": attrs.get("href", ""), "text": []}
        if tag == "usos-frame" and "zajecia" in attrs.get("class", "").split():
            self.frame = {"text": [], "termLabel": None, "periodRaw": None, "hoursRaw": None, "assessmentRaw": None}
        if tag == "h2" and self.frame is not None:
            self.heading = []
        if tag == "dt":
            self.definition_key = []
            self.definition_value = None
        if tag == "dd":
            self.definition_value = []

    def handle_data(self, data):
        if self.row is not None:
            self.row["text"].append(data)
            if self.link is not None:
                self.link["text"].append(data)
        if self.frame is not None:
            self.frame["text"].append(data)
        if self.heading is not None:
            self.heading.append(data)
        if self.definition_key is not None:
            self.definition_key.append(data)
        if self.definition_value is not None:
            self.definition_value.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.link is not None and self.row is not None:
            self.link["text"] = " ".join(" ".join(self.link["text"]).split())
            self.row["links"].append(self.link)
            self.link = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None
        if tag == "h2" and self.heading is not None and self.frame is not None:
            heading = " ".join(" ".join(self.heading).split())
            match = re.search(r'Zajęcia w cyklu\s*["“](.*?)["”]', heading)
            if match:
                self.frame["termLabel"] = match.group(1).strip()
            self.heading = None
        if tag == "dt" and self.definition_key is not None:
            self.pending_definition_key = " ".join(" ".join(self.definition_key).split()).rstrip(":")
            self.definition_key = None
        if tag == "dd" and self.pending_definition_key is not None and self.definition_value is not None:
            key = self.pending_definition_key
            value = " ".join(" ".join(self.definition_value).split())
            self.definitions.append((key, value))
            if self.frame is not None:
                if key == "Typ zajęć":
                    self.frame["hoursRaw"] = value
                elif key == "Okres":
                    self.frame["periodRaw"] = value
                elif key == "Zaliczenie":
                    self.frame["assessmentRaw"] = value
            self.pending_definition_key = None
            self.definition_value = None
        if tag == "usos-frame" and self.frame is not None:
            if self.frame["termLabel"]:
                self.frames.append(self.frame)
            self.frame = None


def _course_link(link, page_url):
    href = unescape(link.get("href", ""))
    if "_action=katalog2/przedmioty/pokazPrzedmiot" not in href:
        return None
    absolute = urljoin(page_url, href)
    parsed = urlparse(absolute)
    query = parse_qs(parsed.query)
    code = query.get("prz_kod", [None])[0]
    if not code:
        return None
    canonical_query = urlencode({"_action": "katalog2/przedmioty/pokazPrzedmiot", "prz_kod": code})
    canonical_url = "{}://{}{}?{}".format(parsed.scheme, parsed.netloc, parsed.path, canonical_query)
    return code, canonical_url


def parse_listing_page(html, page_url, unit_code="2812", unit_name="Instytut Matematyczny"):
    """Extract only rows explicitly owned by the configured Mathematics unit."""
    parser = _PageParser()
    parser.feed(html)
    parsed_rows = []
    for row in parser.rows:
        text = " ".join(" ".join(row["text"]).split())
        links = row["links"]
        course_links = [(link, _course_link(link, page_url)) for link in links]
        course_links = [(link, pair) for link, pair in course_links if pair]
        if not course_links:
            parsed_rows.append({"text": text, "course": None})
            continue

        unit_links = []
        for link in links:
            href = unescape(link.get("href", ""))
            if "_action=katalog2/jednostki/pokazJednostke" not in href:
                continue
            unit_query = parse_qs(urlparse(urljoin(page_url, href)).query)
            if unit_query.get("kod", [None])[0] == unit_code and link.get("text", "").strip() == unit_name:
                unit_links.append(link)
        names = [link["text"].strip() for link, _ in course_links if link["text"].strip().lower() != "strona przedmiotu"]
        details = [pair for link, pair in course_links if "strona przedmiotu" in link["text"].lower()]
        if not names:
            names = [link["text"].strip() for link, _ in course_links]
        if not unit_links or not details or not names:
            parsed_rows.append({"text": text, "course": None})
            continue
        code = details[0][0]
        name = names[0]
        parsed_rows.append({
            "text": text,
            "course": {
                "externalId": code,
                "name": name,
                "sourceUrl": details[0][1],
                "unitName": unit_name,
            },
        })

    courses = []
    for index, row in enumerate(parsed_rows):
        if not row["course"]:
            continue
        description = None
        marker = re.search(r"Skrócony opis\s*:?(.*?)(?=\s+(?:Pełny opis|Zajęcia w cyklu|Zaliczenie|Strona przedmiotu|Lista studentów|Koordynatorzy|Prowadzący grup)\b|$)", row["text"], re.I)
        if marker:
            description = _clean(marker.group(1))[:4000]
        cursor = index + 1
        while cursor < len(parsed_rows) and not parsed_rows[cursor]["course"]:
            adjacent_text = _clean(parsed_rows[cursor]["text"])
            if adjacent_text and not description:
                description = adjacent_text[:4000]
            cursor += 1
        if description and "nie podano opisu skróconego" in description.lower():
            description = None
        courses.append({**row["course"], "description": description})

    next_page_url = urljoin(page_url, parser.next_page) if parser.next_page else None
    return {
        "courses": courses,
        "courseCount": len(courses),
        "declaredCount": parser.nav_count,
        "nextPageUrl": next_page_url,
    }


def parse_detail_page(html, page_url):
    """Extract minimal course, term, and assessment data from current USOSweb markup."""
    parser = _PageParser()
    parser.feed(html)
    definitions = {}
    for key, value in parser.definitions:
        definitions.setdefault(key, value)
    query = parse_qs(urlparse(page_url).query)
    external_id = query.get("prz_kod", [None])[0]
    name = definitions.get("Nazwa przedmiotu")
    unit_name = definitions.get("Jednostka")
    if not external_id or not name:
        raise ValueError("detail page is missing course code or name")
    if unit_name != "Instytut Matematyczny":
        raise ValueError("detail page does not belong to Instytut Matematyczny")
    ects_raw = definitions.get("Punkty ECTS i inne")
    if ects_raw:
        ects_raw = re.split(r"Podstawowe informacje o zasadach przyporządkowania punktów ECTS", ects_raw, maxsplit=1, flags=re.I)[0].strip()
        ects_raw = re.split(r"Zobacz reguły punktacji", ects_raw, maxsplit=1, flags=re.I)[0].strip()
    return {
        "externalId": external_id,
        "name": name,
        "unitName": unit_name,
        "ectsRaw": ects_raw,
        "shortDescription": definitions.get("Skrócony opis"),
        "terms": [
            {
                "termLabel": frame["termLabel"],
                "periodRaw": frame["periodRaw"],
                "hoursRaw": frame["hoursRaw"],
                "assessmentRaw": frame["assessmentRaw"],
            }
            for frame in parser.frames
        ],
    }
