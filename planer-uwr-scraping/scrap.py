"""Fetch the public II catalog and produce a validated catalog v2 bundle."""
import argparse
import json
import tempfile
from pathlib import Path

from scrapy import signals
from scrapy.crawler import CrawlerProcess

from catalog_adapter import adapt_records
from spiders.courses import CoursesSpider
from spiders.offer import OfferSpider


def build_bundle(courses, offers, *, partial):
    bundle = adapt_records(courses, offers)
    manifest = bundle["snapshot"]["manifest"]
    if not courses or not offers:
        manifest["errors"].append("Missing courses or offer records")
    if partial or manifest["errors"]:
        manifest["completeness"] = "partial"
    return bundle


def publish_bundle(bundle, output):
    manifest = bundle["snapshot"]["manifest"]
    if manifest["completeness"] == "partial" or manifest["errors"]:
        raise ValueError("Refusing to publish an incomplete II catalog")
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent, delete=False) as file:
        temporary = Path(file.name)
        try:
            json.dump(bundle, file, ensure_ascii=False, indent=2)
            file.write("\n")
            file.close()
            temporary.replace(output)
        finally:
            temporary.unlink(missing_ok=True)


def collect(max_details, cache_dir):
    process = CrawlerProcess(settings={
        "LOG_LEVEL": "WARNING",
        "COOKIES_ENABLED": False,
        "ROBOTSTXT_OBEY": True,
        "REDIRECT_ENABLED": False,
        "CONCURRENT_REQUESTS": 1,
        "DOWNLOAD_DELAY": 1.0,
        "RANDOMIZE_DOWNLOAD_DELAY": False,
        "DOWNLOAD_TIMEOUT": 20,
        "RETRY_TIMES": 1,
        "HTTPCACHE_ENABLED": True,
        "HTTPCACHE_DIR": str(cache_dir.resolve()),
        "HTTPCACHE_EXPIRATION_SECS": 3600,
        "HTTPCACHE_IGNORE_HTTP_CODES": list(range(300, 600)),
        "USER_AGENT": "Planer-UWr/2.0 (public course catalog)",
    })
    crawlers = []
    for spider in (CoursesSpider, OfferSpider):
        crawler = process.create_crawler(spider)
        rows = []
        crawler.signals.connect(lambda item, rows=rows: rows.append(item), signal=signals.item_scraped, weak=False)
        process.crawl(crawler, max_details=max_details)
        crawlers.append((crawler, rows))
    process.start()
    for crawler, rows in crawlers:
        if crawler.spider is None or crawler.stats is None:
            raise ValueError(f"Failed to initialize {crawler.spidercls.name} crawl")
        stats = crawler.stats.get_stats()
        expected = crawler.spider.expected
        print(f"{crawler.spider.name}: {len(rows)}/{expected} details, "
              f"{stats.get('downloader/request_count', 0)} requests, {stats.get('httpcache/hit', 0)} cache hits")
        if (stats.get("finish_reason") != "finished" or not expected or len(rows) != expected
                or stats.get("log_count/ERROR") or stats.get("spider_exceptions/count")
                or stats.get("dupefilter/filtered") or stats.get("httperror/response_ignored_count")):
            raise ValueError(f"Failed or incomplete {crawler.spider.name} crawl")
    return [sorted(rows, key=lambda row: (row["semester"], row["id"])) for _, rows in crawlers]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--full", action="store_true", help="Fetch all semesters and the entire offer")
    mode.add_argument("--max-details", type=int, choices=range(1, 6), default=1,
                      help="Smoke test per source, default 1. No catalog file is published.")
    parser.add_argument("--output", type=Path, default=Path("output/ii.json"))
    args = parser.parse_args(argv)
    try:
        courses, offers = collect(None if args.full else args.max_details, args.output.parent / "ii-cache")
        bundle = build_bundle(courses, offers, partial=not args.full)
        manifest = bundle["snapshot"]["manifest"]
        print(json.dumps(manifest, ensure_ascii=False))
        if manifest["errors"]:
            return 1
        if args.full:
            publish_bundle(bundle, args.output)
        return 0
    except (ValueError, OSError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    raise SystemExit(main())
