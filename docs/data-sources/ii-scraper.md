# Instytut Informatyki: adapter obecnego eksportu Scrapy

## Obserwacje źródła z 2026-12-20

Wykonano ograniczone anonimowe GET-y do stron list, bez uruchamiania spiderów:

- `https://zapisy.ii.uni.wroc.pl/courses/` zwróciła HTTP 200 i 77 rekordów w
  `#courses-data`. Pierwszy rekord ma ID `4496`, nazwę „AI i społeczeństwo”,
  typ `14`, tag `22` i URL `/courses/ai-i-spoeczenstwo-202627-zimowy`.
- `https://zapisy.ii.uni.wroc.pl/offer/` zwróciła HTTP 200 i 664 rekordy.
  Pierwszy rekord ma ID `2500`, nazwę „Advanced Data Mining”, typ `39`, status
  `IN_VOTE`, semestr `l` i tagi `[8, 21, 7]`.
- Publiczna karta ID `4496` podała ECTS `1`, godziny `15 (sem.)` i egzamin
  `Nie`. Karta ID `2500` podała ECTS `6` i egzamin `Tak`.

Fixtures `planer-uwr-scraping/fixtures/courses.json` i `offer.json` zawierają
te małe, rzeczywiste przykłady. Nie zawierają pełnych opisów, których nie
potrzebuje ten adapter. Osobny `invalid_rows.json` jest celowo wadliwym
fixture do testu walidacji i nie jest rekordem źródłowym.

## Adapter

`planer-uwr-scraping/catalog_adapter.py` działa offline na istniejących plikach
`courses.json` i `offer.json`. Zwraca snapshot zgodny z kontraktem katalogu
v2, osobną listę lokalnych klasyfikacji (`courseType`, `effects`, `tags`,
`recommendedForFirstYear`) oraz osobne legacy metadata. `courses` i `offer`
mają osobne UIDs edycji; semester label jest zachowany dosłownie i nie jest
zamieniany na niezidentyfikowany `AcademicTerm`. Brak ECTS daje
`{"status":"unknown","value":null}`. Manifest ma kompletność `unknown`,
bo dotychczasowe JSON-y nie zawierają dowodu kompletności scrape’a.

Uruchomienie na fixture bez zapisu:

```bash
cd planer-uwr-scraping
python3 catalog_adapter.py --courses fixtures/courses.json --offer fixtures/offer.json
```

Adapter nie uruchamia sieci ani Scrapy. Dla lokalnych eksportów można wskazać
`--output`, ale wynik nadal nie powinien być użyty do nadpisania katalogu bez
osobnej walidacji manifestu.

## Ograniczenie istniejących spiderów

Lokalnych plików Scrapy `output/courses.json` i `output/offer.json` nie ma; są
ignorowane przez Git. Pełnego scrapera w tym PR nie uruchamiano. Ograniczone
GET-y do kart szczegółów wykazały, że bieżący HTML używa tabeli
`.table-infobox` z etykietami „ECTS” i „Egzamin”; istniejące spider’y szukają
`#table-info`. Nie potwierdzono więc, że ich selektory szczegółów nadal
działają. Ten PR nie zmienia spiderów ani nie deklaruje, że świeży pełny
Scrapy run działa; aktualizacja selektorów wymaga osobnego zakresu i testu
kontrolowanego.
