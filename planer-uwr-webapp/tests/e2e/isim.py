"""Browser acceptance test against the isolated test catalog."""
import json
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def exercise(browser, url, file):
    context = browser.new_context(viewport={"width": 1440, "height": 960})
    page = context.new_page()
    page.goto(url)
    expect(page.get_by_text("Katalog testowy", exact=False)).to_be_visible()
    page.locator("#plan-name").fill("ISIM 2025")
    page.get_by_role("button", name="Utwórz plan").click()
    program = page.locator(".requirements-toolbar select").first
    program.select_option("isim-2025-v1")
    expect(page.locator(".requirement")).to_have_count(50)
    expect(page.locator(".draft-label")).to_have_text("Wersja robocza")

    catalog = page.get_by_role("complementary", name="Katalog przedmiotów")
    expect(catalog.get_by_text("Edycje: 3")).to_be_visible()
    catalog.get_by_label("Źródło").select_option("uwr-usos")
    catalog.get_by_label("Szukaj przedmiotu").fill("oAnMat1")
    catalog.get_by_label("Dodaj Analiza matematyczna 1").click()
    credits = page.get_by_label("ECTS · Analiza matematyczna 1")
    total = page.locator(".requirement").filter(has_text="Punkty do ukończenia studiów")
    expect(total).to_contain_text("Brak danych")
    credits.select_option("11")
    expect(total).to_contain_text("ECTS: 11")
    expect(total).to_contain_text("Niespełnione")

    catalog.get_by_label("Szukaj przedmiotu").fill("")
    catalog.get_by_label("Źródło").select_option("ii-enrolment")
    catalog.get_by_label("Semestr docelowy").select_option("2")
    catalog.get_by_label("Dodaj Advanced Data Mining").click()
    expect(page.locator(".semester-wrapper").nth(1)).to_contain_text("Advanced Data Mining")
    page.get_by_label("ECTS · Advanced Data Mining").select_option("manual")
    page.get_by_label("Własne ECTS").fill("3.5")
    page.get_by_role("button", name="Zapisz", exact=True).click()
    expect(total).to_contain_text("ECTS: 14.5")

    manual = page.locator(".requirement").filter(has_text="Zaliczenie Miary i całki")
    manual.locator("summary").click()
    manual.get_by_role("button", name="Potwierdź spełnienie").click()
    expect(manual).to_contain_text("Spełnione · potwierdzone ręcznie")
    page.reload()
    expect(credits).to_have_value("11")
    expect(manual).to_contain_text("Spełnione · potwierdzone ręcznie")
    page.goto(url)
    with page.expect_download() as download:
        page.get_by_role("button", name="Eksportuj JSON").click()
    download.value.save_as(file)
    context.close()

    data = json.loads(file.read_text())
    assert data["schemaVersion"] == 2
    plan, = data["plans"]
    assert plan["programVersionId"] == "isim-2025-v1"
    assert plan["manualConfirmations"] == [
        {"programVersionId": "isim-2025-v1", "cohort": 2025, "ruleId": "miara-zaliczenie"}
    ]
    first = plan["semesters"][0]["courses"][0]
    assert first["courseUid"] == "uwr-usos:28-MT-S-oAnMat1"
    assert first["ectsSelection"] == {"kind": "source", "value": 11, "optionId": "11", "provenance": "usos-html"}
    assert plan["semesters"][1]["courses"][0]["ectsSelection"] == {"kind": "manual", "value": 3.5}
    print("ISIM: catalog, credits, evaluation, confirmation, reload and export passed")


def restore(browser, url, file):
    context = browser.new_context(viewport={"width": 1440, "height": 960})
    page = context.new_page()
    page.goto(url)
    expect(page.get_by_text("Nie masz jeszcze żadnych planów.")).to_be_visible()
    expect(page.get_by_role("button", name="Importuj JSON")).to_be_enabled()
    page.locator('input[type="file"]').set_input_files(file)
    page.get_by_role("link", name="ISIM 2025").click()
    expect(page.get_by_label("ECTS · Analiza matematyczna 1")).to_have_value("11")
    expect(page.locator(".requirement").filter(has_text="Punkty do ukończenia studiów")).to_contain_text("ECTS: 14.5")
    manual = page.locator(".requirement").filter(has_text="Zaliczenie Miary i całki")
    expect(manual).to_contain_text("Spełnione · potwierdzone ręcznie")
    manual.locator("summary").click()
    manual.get_by_role("button", name="Cofnij potwierdzenie").click()
    page.reload()
    expect(manual).to_contain_text("Do weryfikacji")
    page.locator(".requirements-toolbar select").first.select_option("informatyka-inzynierska-2025-v1")
    expect(page.locator(".requirement")).to_have_count(43)
    context.close()
    print("Fresh browser: import, restored values, undo and engineering program passed")


if __name__ == "__main__":
    with sync_playwright() as playwright, tempfile.TemporaryDirectory() as directory:
        browser = playwright.chromium.launch()
        exported = Path(directory) / "plans.json"
        exercise(browser, sys.argv[1], exported)
        restore(browser, sys.argv[1], exported)
        browser.close()
