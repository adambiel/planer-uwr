# USOS UWr: decyzja źródłowa HTML i historyczne discovery API

## Wniosek i stan dowodów

**Bieżąca kompletność katalogu: `unknown`.** Użytkownik potwierdził kompletność snapshotu listy zaobserwowanego 2026-12-20 (20 209 unikalnych kodów po przejściu 41 stron). To potwierdzenie nie opisuje stanu katalogu w późniejszym terminie ani stron szczegółów.

Historyczne próby API: host `usosapps.uni.wroc.pl` nie rozwiązywał się w testowanym środowisku, a próba `/services/fac/search` na hoście WWW zwróciła HTTP 404. Szczegóły są poniżej. API nie jest bieżącym kierunkiem ingestion.

## Historyczne discovery API (nie jest bieżącym kierunkiem implementacji)

- [USOS API: wydziały i jednostki](https://apps.usos.edu.pl/developers/api/services/fac/): `fac/search` wymaga `lang` i `query`; wynik ma `items` i `next_page`; `num` ma limit 20, a jedno zapytanie nie zwraca więcej niż 100 wyników. `fac/faculty` udostępnia `stats.course_count`, ale dokumentacja określa statystyki jako przybliżone i potencjalnie `null`. `fac/subfaculties_deep` zwraca potomne ID bez jednostki głównej.
- [USOS API: kursy](https://apps.usos.edu.pl/developers/api/services/courses/): anonimowe `courses/search` akceptuje `fac_id` i `fac_deep`; limit wynosi 20 na stronę i 100 na zapytanie. `courses/course` ignoruje OAuth. `course_edition` dopuszcza opcjonalne OAuth; probe pyta wyłącznie o `course|term`, bez pól użytkownika, uczestników ani ocen. `ects_credits_simplified` jest uproszczone i nie stanowi wiążącej wartości ECTS.
- [USOS API: terminy](https://apps.usos.edu.pl/developers/api/services/terms/): `terms_index` jest anonimowe, wymaga HTTPS i może zwrócić terminy semestralne.
- Dane należy odpytwać z instalacji UWr `https://usosapps.uni.wroc.pl`, a nie z serwera dokumentacji `apps.usos.edu.pl`.

Sama wartość `next_page=false` przed limitem nie dowodzi kompletności względem całego katalogu. Z kolei osiągnięcie 100 wyników przy `next_page=true` oznacza, że odpowiedź jest częściowa. Przybliżony `course_count` z jednostki może pomóc wykryć rozbieżność, ale nie jest niezależnym, dokładnym licznikiem pozwalającym potwierdzić kompletność.

## Probe

`planer-uwr-scraping/usos_probe/probe.py` jest osobnym, tylko do odczytu narzędziem opartym na bibliotece standardowej Pythona. Wykonuje żądania sekwencyjnie, z timeoutem 10 s i przerwą co najmniej 250 ms między żądaniami. Nie używa tokenu ani OAuth. Szuka dwóch nazw jednostek, wybiera ID tylko wtedy, gdy trafienie nazwy jest dokładnie jednoznaczne, pobiera szczegóły i potomków, a następnie pobiera do 100 wyników kursów dla każdej rozpoznanej jednostki. Maksimum to 19 żądań. Raport JSON wypisuje na stdout; niczego nie zapisuje do aplikacji ani bazy.

Uruchomienie z katalogu `planer-uwr-scraping/`:

```bash
python -m usos_probe.probe
```

Historyczny probe API przyjmuje `USOS_API_BASE_URL` lub `--base-url`; to nie jest konfiguracja bieżącego scrapera HTML. Timeout można zmienić przez `--timeout`. Nie przekazuj tokenów ani danych prywatnych. Zachowaj JSON raportu wraz z komendą i datą, a przed udostępnieniem sprawdź, czy nie zawiera pól opisowych, których redystrybucja jest ograniczona.

## Próba online

Wykonano jeden anonimowy GET:

```bash
curl -sS -D - --max-time 15 -G \
  --data-urlencode 'lang=pl' \
  --data-urlencode 'query=Instytut Matematyczny' \
  --data-urlencode 'num=20' \
  --data-urlencode 'start=0' \
  'https://usosapps.uni.wroc.pl/services/fac/search'
```

Wynik: `curl: (6) Could not resolve host: usosapps.uni.wroc.pl`, exit code 6. Nie otrzymano statusu HTTP ani treści odpowiedzi.

Następnie uruchomiono probe:

```bash
cd planer-uwr-scraping
python3 -m usos_probe.probe
```

Probe wykonał trzy sekwencyjne GET-y: dwa `fac/search` i jeden `terms_index`. Każdy zwrócił `http_status: null` oraz błąd DNS `No address associated with hostname`; proces zakończył się kodem 1. Nie odpytano szczegółów jednostek, kursów ani edycji, bo nie uzyskano żadnego `fac_id` ani kursu. Łącznie wykonano cztery próby GET (jedną przez `curl`, trzy przez probe); żadna nie dotarła do warstwy HTTP.

Po potwierdzeniu przez użytkownika, że DNS `usosweb.uwr.edu.pl` wskazuje CNAME `lb.uni.wroc.pl` i IPv4 `156.17.93.137`, wykonano jeszcze jeden GET:

```bash
curl -sS -D - --max-time 10 -G \
  --data-urlencode 'lang=pl' \
  --data-urlencode 'query=Instytut Matematyczny' \
  --data-urlencode 'num=1' \
  --data-urlencode 'start=0' \
  'https://usosweb.uwr.edu.pl/services/fac/search'
```

Wynik: HTTP 404, `server: nginx`. DNS hosta WWW działa, ale ten endpoint API nie odpowiada pod nim. Nie należy zmieniać `USOS_API_BASE_URL` na `usosweb.uwr.edu.pl` bez potwierdzenia aktualnego API base URL i ścieżek przez UWr.

## Co jest potrzebne, aby rozstrzygnąć kompletność

To była rekomendacja po PR002 i została zastąpiona decyzją projektową po PR002b: PR005 ma użyć publicznego HTML USOSweb. Zachowano ten akapit w części historycznej, aby odróżnić pierwotny wynik od aktualnego kierunku.

## Bieżące źródło ingestion: publiczny katalog HTML USOSweb — spike 002a

Anonimowy GET do publicznego wyszukiwania przedmiotów:

```text
https://usosweb.uwr.edu.pl/kontroler.php?_action=katalog2%2Fprzedmioty%2FszukajPrzedmiotu
```

zwrócił HTTP 200. Strona HTML zawiera `table-nav-bar` z atrybutem
`elements-count=20209`, zakresem `1..30` i URL-em następnej strony z
`tab0350_offset=30&tab0350_limit=30`. Linki kart przedmiotów zawierają
`prz_kod`. W jednej pozycji są powtórzone linki do tego samego kodu (w tym
link „Strona przedmiotu”), więc parser probe’a scala kody i raportuje liczbę
powtórnych linków.

Probe `planer-uwr-scraping/usos_probe/html_probe.py` wykonał dwa kolejne GET-y:
oba zwróciły HTTP 200, dając 60 unikalnych kodów, 60 powtórnych linków oraz
informację o dalszych stronach. Raport ma status `partial`. Widoczny licznik
HTML nie został uzgodniony z pełnym przejściem stron ani niezależnym źródłem,
więc nie stanowi dowodu kompletności. Probe zgłasza `partial`, kiedy widzi
dalsze strony, a po zakończeniu widocznej paginacji zgłasza `unknown` bez
niezależnej weryfikacji. To tylko spike dostępności i parsowania; nie jest to
produkcyjny scraper ani importer.

## Pełna widoczna enumeracja HTML — spike 002b

Katalog zaakceptował `tab0350_limit=500`; pojedynczy GET strony z tym limitem
zwrócił HTTP 200, 500 unikalnych kodów i offset następnej strony równy 500.
Pełny probe `planer-uwr-scraping/usos_probe/html_enumerate.py` wykonał 41
sekwencyjnych GET-ów z sekundową przerwą. Wszystkie zwróciły HTTP 200. Probe
doszedł do strony końcowej, zebrał 20 209 unikalnych kodów przy liczniku HTML
20 209 i nie wykrył powtórzeń kodów między stronami. Każda pozycja zawierała
też powtórzony link do tej samej karty przedmiotu.

To jest dowód, że widoczną paginację da się przejść przy stanie katalogu z
2026-12-20. Probe samodzielnie raportuje `catalog_completeness: unknown`, bo
licznik HTML nie jest niezależnym źródłem. Po przeglądzie raportu użytkownik
jawnie potwierdził kompletność tego zaobserwowanego snapshotu 2026-12-20 na
podstawie pełnego przejścia 41 stron, zgodności liczności 20 209 i braku
powtórzeń między stronami. To ludzkie potwierdzenie dotyczy stanu w chwili
próby, a nie przyszłych zmian katalogu.

## Decyzja projektu po PR002b

Bieżącym źródłem danych USOS dla MVP jest publiczny katalog HTML USOSweb pod adresem wskazanym w tym raporcie. PR002b przeszedł wszystkie 41 stron listy (20 209 unikalnych kodów) w dniu 2026-12-20, a użytkownik potwierdził kompletność tego snapshotu. To potwierdzenie jest historyczne i nie dowodzi kompletności kolejnych uruchomień ani poprawności parsera stron szczegółów. PR005 ma dodać scraper HTML; API opisane wyżej pozostaje wynikiem wcześniejszego discovery i nie jest implementowane.

Pełny scrape stron szczegółów całego katalogu może wymagać około 20 tys. żądań; to nie jest zakres PR005, który ogranicza się do oferty Instytutu Matematycznego (261 pozycji w obserwacji 2026-12-20). PR005 wymaga jawnego limitu (maksymalnie 261 na podstawie zaobserwowanej listy) dla żądań szczegółów i nie uruchamia ich automatycznie w testach ani CI.

## PR005: oferta Instytutu Matematycznego (2026-12-20)

Użytkownik wskazał, że opisy zgodne z tym importerem są tylko w przedmiotach Instytutu Matematycznego. Strona jednostki zwróciła kod `2812`; jej link „Prowadzone przedmioty” prowadzi do `method=faculty_organized&jed_org_kod=2812`. Odpowiedź listy miała tytuł „Oferta przedmiotowa jednostki Instytut Matematyczny”, deklarowała 261 pozycji, a pierwsza strona zawierała 30 wierszy. Link `next-page-url` używał `tabef26_offset`/`tabef26_limit`, więc nazwa offsetu tabeli zależy od renderowanej strony.

Ograniczony smoke test scrapera wykonał jeden GET listy IM i dwa GET-y szczegółów IM; wszystkie odpowiedzi były HTTP 200. Dodatkowe GET-y discovery potwierdziły stronę jednostki i akcję jej oferty. W wierszach znaleziono krótki opis oraz osobny link „Strona przedmiotu”. Dla `28-MT-S-oAnMat1` strona szczegółów zawierała m.in. kod, nazwę, jednostkę, skrócony opis, kilka cykli semestralnych, godziny i zaliczenie. Pole „Punkty ECTS i inne” zwracało `0 LUB 5.00 LUB 11.00 (w zależności od programu)`, dlatego importer zachowuje surowy tekst w metadanych i ustawia canonical ECTS na `unknown`. Wiersze innych jednostek są odrzucane.

Uruchomiono ograniczony scraper `python3 -m usosweb.scrape --max-pages 1 --max-details 2 --output /tmp/usosweb-pr005-smoke.json --cache-dir /tmp/usosweb-pr005-cache`; wynik: 30 pozycji listy, 2 pobrane szczegóły, 4 edycje, manifest `partial` (lista ograniczona do jednej strony). Pełny przebieg samej listy dla jednostki IM wykonał 9 GET-ów (pierwsza strona z cache, 8 świeżych), wszystkie HTTP 200; wynik: 261 unikalnych kodów przy liczniku 261, terminalna strona osiągnięta, brak błędów. Manifest pozostaje `unknown`, ponieważ licznik pochodzi z tego samego HTML. Nie pobrano wszystkich 261 stron szczegółów.

Uruchomienie PR005 z katalogu `planer-uwr-scraping/`:

```bash
# Pełna lista IM, bez pobierania szczegółów
python3 -m usosweb.scrape --max-pages 20 --max-details 0 \
  --output output/usosweb-mathematics.json

# Ograniczony smoke test: najwyżej dwa szczegóły
python3 -m usosweb.scrape --max-pages 20 --max-details 2 \
  --output output/usosweb-mathematics-smoke.json
```

Cache HTML jest lokalny w `output/usosweb-cache`; użyj `--refresh-cache`, by ominąć cache. `--max-details` jest ograniczone do 261, na podstawie zaobserwowanego stanu listy z 2026-12-20. Pełne pobranie wszystkich szczegółów nadal wymaga jawnego uruchomienia z limitem i weryfikacji manifestu.

## Pełny test szczegółów IM — 2026-12-26

Polecenie: `python3 -m usosweb.scrape --max-pages 20 --max-details 261 --output /tmp/usosweb-pr005-full-20261226.json --cache-dir /tmp/usosweb-pr005-full-cache-20261226` z katalogu `planer-uwr-scraping/`. Restart serwera przerwał pierwszą próbę po 191 plikach cache; wznowienie użyło tych plików. Końcowy kod wyjścia: 0. Wszystkie 9 stron listy i 261 stron szczegółów zwróciło HTTP 200; 261/261 szczegółów sparsowano, utworzono 660 edycji i nie zgłoszono błędów. Manifest pozostał `unknown`, bo licznik 261 pochodzi z tej samej strony HTML. JSON i cache pozostają w `/tmp`, nie w repozytorium.

Ocena pól: raw ECTS nie jest jedną uniwersalną liczbą — część kursów ma warianty zależne od programu, a 32 mają `(brak)`. Dlatego wszystkie 660 canonical pól ECTS pozostają `unknown`. W każdej edycji odczytano cykl, okres dat, godziny i tekst zaliczenia. Krótki opis z listy był obecny w 164 z 261 pozycji; 97 go nie miało. Parser pobiera też skrócony opis ze strony szczegółów, gdy dostępny. Przed wykorzystaniem wartości do reguł ISIM trzeba przypisać ECTS do konkretnego programu/edycji ręcznie lub z oficjalnego źródła.
