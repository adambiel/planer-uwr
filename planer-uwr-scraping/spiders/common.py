"""Shared parsing for the two public II listings."""
import json
from urllib.parse import unquote, urlsplit

import scrapy


ORIGIN = "https://zapisy.ii.uni.wroc.pl"


def public_url(response, link, prefix):
    if not isinstance(link, str) or any(char.isspace() or char == "\\" for char in link):
        raise ValueError(f"Invalid link in {prefix} listing")
    url = response.urljoin(link)
    parts = urlsplit(url)
    path = unquote(parts.path)
    if (parts.scheme != "https" or parts.netloc != "zapisy.ii.uni.wroc.pl"
            or not parts.path.startswith(prefix) or "\\" in path
            or any(segment in (".", "..") for segment in path.split("/"))):
        raise ValueError(f"Unexpected link in {prefix} listing")
    return url


class EnrolmentSpider(scrapy.Spider):
    allowed_domains = ["zapisy.ii.uni.wroc.pl"]

    def __init__(self, max_details=None, **kwargs):
        super().__init__(**kwargs)
        self.max_details = max_details
        self.expected = 0

    def listing_requests(self, response, semester=None):
        data = response.css("#courses-data::text").get()
        rows = json.loads(data) if data else None
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"Missing course list at {response.url}")
        for row in rows:
            if self.max_details is not None and self.expected >= self.max_details:
                break
            url = public_url(response, row["url"], f"/{self.name}/")
            course = {**row, "url": url.removeprefix(ORIGIN)}
            if semester is not None:
                course["semester"] = semester
            self.expected += 1
            yield scrapy.Request(url, callback=self.parse_details(course), dont_filter=True)

    def parse_details(self, course):
        def parse(response):
            table = response.css("table.table-infobox")
            if len(table) != 1:
                raise ValueError(f"Missing or ambiguous course table at {response.url}")
            fields = {}
            for row in table.css("tr"):
                label = row.xpath("normalize-space(th)").get()
                if label in ("ECTS", "Egzamin"):
                    if label in fields:
                        raise ValueError(f"Duplicate {label} at {response.url}")
                    fields[label] = row.xpath("normalize-space(td)").get()
            if "ECTS" not in fields or "Egzamin" not in fields:
                raise ValueError(f"Missing ECTS or exam field at {response.url}")
            hours = [item.xpath("normalize-space(.)").get() for item in table.css("#hours li, #hours > span")]
            description = response.css(".description .markdown").xpath("string(.)").get()
            yield {
                **course,
                "ects": fields["ECTS"] or None,
                "hours": hours or None,
                "exam": {"Tak": True, "Nie": False, "Yes": True, "No": False}.get(fields["Egzamin"]),
                "description": description.strip() if description else None,
            }
        return parse
