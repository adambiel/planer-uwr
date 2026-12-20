"""Convert existing II Scrapy JSON exports into the catalog v2 snapshot shape."""

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote


PROVIDER = "ii-enrolment"
OFFER_STATUSES = {"IN_OFFER", "IN_VOTE", "WITHDRAWN"}
OFFER_SEMESTERS = {"l", "z", "u"}


def _uid(external_id):
    return f"{PROVIDER}:{external_id}"


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _required_int(record, key):
    value = record.get(key)
    if not _is_int(value):
        raise ValueError(f"{key} must be an integer")
    return value


def _required_string(record, key):
    value = record.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{key} must be a non-empty string")
    return value


def _integer_list(record, key):
    value = record.get(key)
    if not isinstance(value, list) or not all(_is_int(item) for item in value):
        raise ValueError(f"{key} must be an array of integers")
    return value


def _ects_value(record):
    value = record.get("ects")
    if value is None or value == "":
        return {"status": "unknown", "value": None}, None
    if _is_int(value) and value >= 0:
        return {"status": "reported", "value": value}, None
    if isinstance(value, str) and re.fullmatch(r"\d+", value.strip()):
        return {"status": "reported", "value": int(value.strip())}, None
    return {"status": "unknown", "value": None}, "invalid ECTS value mapped to unknown"


def _exam_value(record):
    value = record.get("exam")
    if value == "Yes":
        return True
    if value == "No":
        return False
    if isinstance(value, bool):
        return value
    return None


def _legacy_metadata(record, source, edition_uid):
    hours = record.get("hours")
    if hours is not None and (
        not isinstance(hours, list) or not all(isinstance(item, str) for item in hours)
    ):
        hours = None
    description = record.get("description")
    if not isinstance(description, str):
        description = None

    metadata = {
        "editionUid": edition_uid,
        "source": source,
        "sourceUrl": record.get("url"),
        "owner": record.get("owner") if _is_int(record.get("owner")) else None,
        "hours": hours,
        "exam": _exam_value(record),
        "description": description,
    }
    if source == "offer":
        metadata["status"] = record.get("status")
        metadata["isOwnerActive"] = record.get("isOwnerActive")
    return metadata


def _normalize_record(record, source, index):
    if not isinstance(record, dict):
        raise ValueError("record must be an object")

    external_id = str(_required_int(record, "id"))
    name = _required_string(record, "name")
    source_url = record.get("url")
    if not isinstance(source_url, str):
        raise ValueError("url must be a string")
    course_type = _required_int(record, "courseType")
    recommended = record.get("recommendedForFirstYear")
    if not isinstance(recommended, bool):
        raise ValueError("recommendedForFirstYear must be a boolean")
    effects = _integer_list(record, "effects")
    tags = _integer_list(record, "tags")
    owner = _required_int(record, "owner")

    if source == "courses":
        semester = record.get("semester")
        if not isinstance(semester, str) or not semester:
            raise ValueError("semester must be a non-empty string for courses records")
    else:
        semester = record.get("semester")
        if not isinstance(semester, str) or semester not in OFFER_SEMESTERS:
            raise ValueError("semester must be l, z, or u for offer records")
        status = record.get("status")
        if not isinstance(status, str) or status not in OFFER_STATUSES:
            raise ValueError("status is not a supported offer status")
        if "isOwnerActive" in record and not isinstance(record["isOwnerActive"], bool):
            raise ValueError("isOwnerActive must be a boolean when present")

    course_uid = _uid(external_id)
    edition_external_id = f"{source}:{external_id}:{quote(semester, safe='')}"
    edition_uid = _uid(edition_external_id)
    ects, ects_issue = _ects_value(record)

    course = {
        "uid": course_uid,
        "provider": PROVIDER,
        "externalId": external_id,
        "name": name,
        "sourceUrl": source_url,
    }
    edition = {
        "uid": edition_uid,
        "provider": PROVIDER,
        "externalId": edition_external_id,
        "courseUid": course_uid,
        # The source semester label is preserved verbatim. It is not mapped to
        # a normalized AcademicTerm until a verified term ID is available.
        "academicTermUid": None,
        "termLabel": semester,
        "ects": ects,
    }
    classification = {
        "editionUid": edition_uid,
        "source": source,
        "courseType": course_type,
        "recommendedForFirstYear": recommended,
        "effects": effects,
        "tags": tags,
    }
    return {
        "course": course,
        "edition": edition,
        "classification": classification,
        "legacyMetadata": _legacy_metadata(record, source, edition_uid),
        "source": source,
        "index": index,
        "issues": [ects_issue] if ects_issue else [],
    }


def adapt_records(courses, offers, observed_at=None):
    if not isinstance(courses, list) or not isinstance(offers, list):
        raise ValueError("courses and offer inputs must be JSON arrays")

    all_input = {"courses": courses, "offer": offers}
    digest_input = json.dumps(all_input, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    snapshot_id = hashlib.sha256(digest_input.encode("utf-8")).hexdigest()
    observed_at = observed_at or datetime.now(timezone.utc).isoformat()

    normalized = []
    errors = []
    for source, records in (("courses", courses), ("offer", offers)):
        for index, record in enumerate(records):
            try:
                item = _normalize_record(record, source, index)
                normalized.append(item)
                errors.extend(
                    f"{source}[{index}]: {issue}" for issue in item["issues"]
                )
            except ValueError as error:
                errors.append(f"{source}[{index}]: {error}")

    courses_by_uid = {}
    editions_by_uid = {}
    for item in normalized:
        course = item["course"]
        previous = courses_by_uid.get(course["uid"])
        if previous is not None and previous["name"] != course["name"]:
            errors.append(
                f"{item['source']}[{item['index']}]: conflicting course name for {course['uid']}"
            )
            continue
        if previous is None:
            courses_by_uid[course["uid"]] = course
        edition_uid = item["edition"]["uid"]
        if edition_uid in editions_by_uid:
            errors.append(
                f"{item['source']}[{item['index']}]: duplicate course edition {edition_uid}"
            )
            continue
        editions_by_uid[edition_uid] = item

    editions = [item["edition"] for item in editions_by_uid.values()]
    classifications = [item["classification"] for item in editions_by_uid.values()]
    legacy_metadata = [item["legacyMetadata"] for item in editions_by_uid.values()]

    snapshot = {
        "manifest": {
            "provider": PROVIDER,
            "snapshotId": snapshot_id,
            "observedAt": observed_at,
            # Scrapy output has no completeness manifest. Never infer complete
            # from a successful JSON parse or the number of rows in a file.
            "completeness": "unknown",
            "recordCounts": {
                "courses": len(courses_by_uid),
                "courseEditions": len(editions),
                "academicTerms": 0,
            },
            "errors": errors,
        },
        "courses": list(courses_by_uid.values()),
        "courseEditions": editions,
        "academicTerms": [],
    }
    return {
        "snapshot": snapshot,
        # Existing courseType/effects/tags remain separate from the normalized
        # course/edition records and are not presented as ISIM classifications.
        "localClassifications": classifications,
        "legacyMetadata": legacy_metadata,
    }


def adapt_json_files(courses_path, offer_path, observed_at=None):
    with Path(courses_path).open(encoding="utf-8") as courses_file:
        courses = json.load(courses_file)
    with Path(offer_path).open(encoding="utf-8") as offer_file:
        offers = json.load(offer_file)
    return adapt_records(courses, offers, observed_at=observed_at)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--courses", required=True, help="Scrapy courses.json")
    parser.add_argument("--offer", required=True, help="Scrapy offer.json")
    parser.add_argument("--output", help="Write the adapted JSON bundle to this local path")
    args = parser.parse_args(argv)
    result = adapt_json_files(args.courses, args.offer)
    rendered = json.dumps(result, ensure_ascii=False, indent=2)
    if args.output:
        Path(args.output).write_text(rendered + "\n", encoding="utf-8")
    else:
        print(rendered)
    return 1 if result["snapshot"]["manifest"]["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
