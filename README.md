# Planer UWr

Planer studiów dla ISIM i Informatyki inżynierskiej UWr, rocznik 2025. Działa bez konta. Reguły obu programów są robocze. Ostateczne decyzje o zaliczeniach podejmuje tutor lub dziekanat.

## Uruchomienie lokalne

### Katalogi IM i II oraz oba programy

Z katalogu głównego uruchom jedno polecenie. Potrzebujesz Dockera z Compose, Bash, tar i curl.

```bash
./start.sh
```

Otwórz [localhost:3077](http://localhost:3077/). Utwórz plan i wybierz **Program** pod semestrami. Wybierz ISIM 2025 lub Informatykę inżynierską 2025. Plany zapisane na tym samym adresie pozostają dostępne w tym samym profilu przeglądarki.

Skrypt korzysta z lokalnych plików `$HOME/planer-ii/im.json` i `$HOME/planer-ii/ii.json`. Na innym komputerze skopiuj oba pliki albo przygotuj je według instrukcji aktualizacji katalogu. Zmienna `PLANER_CATALOG_DIR` pozwala wskazać inny katalog, a `PLANER_PORT` inny port. Przy każdym starcie skrypt sprawdza oba pliki przed importem, używa wydzielonej bazy i odświeża aplikację. Dane o niepotwierdzonej kompletności są widoczne w trybie testowym. W przeglądarce odśwież kartę, żeby wczytać nowy katalog.

Zatrzymanie aplikacji i bazy z zachowaniem danych

```bash
docker compose -p planer-local -f compose.local.yml stop
```

### Podgląd z przykładowymi danymi

Potrzebujesz Dockera z Compose i przeglądarki. W katalogu głównym repozytorium uruchom podgląd z przykładowymi kursami IM i II:

```bash
bash planer-uwr-webapp/tests/e2e/run.sh --preview
```

Otwórz adres wypisany w terminalu. Skrypt tworzy tymczasową bazę i wybiera wolny port. Zakończ podgląd przez Ctrl+C. Przed kolejnym uruchomieniem wyeksportuj plany, jeśli chcesz je przenieść na nowy adres.

Do zwykłej pracy z trwałą bazą i stałym portem użyj Compose:

```bash
docker compose --env-file .env.example up --build
```

Otwórz [localhost:7777](http://localhost:7777/). Parametry z `.env.example` służą do pracy lokalnej. Jeżeli MongoDB jeszcze się inicjalizuje, poczekaj na gotowość bazy i ponów uruchomienie aplikacji. Domyślnie planer wyświetla zatwierdzone katalogi. Nowa baza jest pusta. Dodanie pliku do katalogu `output` wymaga jeszcze jawnego importu opisanego niżej.

## Pierwszy plan

1. Wpisz nazwę i wybierz liczbę semestrów. ISIM trwa 6 semestrów, Informatyka inżynierska 7. Kliknij **Utwórz plan**.
2. Pod semestrami wybierz **Program**. Panel pokaże wersję, rocznik, wynik planu i filtr statusów. Zmiana programu zachowuje wpisy oraz decyzje przypisane do wcześniejszej wersji.
3. W katalogu wybierz źródło, wyszukaj kurs i wskaż semestr docelowy. Kliknij **Dodaj** albo przeciągnij kurs. Przy pustym katalogu możesz użyć formularza **Przedmiot własny**.
4. W karcie kursu wybierz wariant ECTS albo **Wartość ręczna**. Wartości źródłowe wymagają potwierdzenia dla danego programu i edycji. Bez wyboru punkty pozostają nieznane. Własny wpis zwiększa sumę po podaniu ECTS. Wymóg konkretnego kursu sprawdzany jest po identyfikatorze.
5. Rozwiń wymaganie, żeby zobaczyć źródło i obliczenia. Przy statusie **Do weryfikacji** możesz użyć **Potwierdź spełnienie** i później **Cofnij potwierdzenie**. Terminy i kolejność kursów przeliczają się po przeniesieniu wpisu.

### Zapis i kopie

Plany v2 przechowuje przeglądarka pod kluczem `planer-uwr:plans:v2`. Dostęp zależy od profilu przeglądarki i adresu aplikacji, w tym portu. Na stronie głównej **Eksportuj JSON** zapisuje wszystkie plany wraz z ECTS, wersją programu i decyzjami. W innym profilu użyj **Importuj JSON**. Import zachowuje lokalną wersję przy konflikcie identyfikatorów, pomija duplikaty i zgłasza kursy spoza katalogu. Po błędzie odczytu zapis jest wstrzymany. Przy konflikcie kart zachowaj kopię i odśwież stronę przed dalszą edycją.

## Aktualizacja katalogu

Źródła mają niezależne wersje. Do aktualizacji potrzebujesz Node 14.17.6 z npm, Pythona 3.10 i dla II także Scrapy. Uruchom poniższe polecenia w katalogu `planer-uwr-scraping/`.

### System Zapisów II

Zainstaluj `uv` i pobierz zależności z blokady. Pierwsze uruchomienie pobiera tylko po jednym szczególe z listy semestralnej i oferty. Wypisuje manifest `partial` bez zapisywania pliku do importu.

```bash
uv sync --frozen
uv run --frozen python scrap.py --max-details 1
```

Po sprawdzeniu próby możesz jawnie pobrać wszystkie dostępne semestry i ofertę. Pełny przebieg wykonuje osobne żądanie dla każdego kursu i może trwać długo.

```bash
uv run --frozen python scrap.py --full --output "$HOME/planer-ii/ii.json"
```

Scraper używa lokalnego cache `ii-cache` obok pliku wynikowego. Jeśli katalog `output` jest tylko do odczytu, podaj własną ścieżkę przez `--output` w obu poleceniach. Po udanym przebiegu zapisuje atomowo katalog v2 z kursami, edycjami, klasyfikacją II i metadanymi. Pełny odczyt ma status `unknown`, ponieważ II nie dostarcza niezależnego potwierdzenia kompletności. Termin oferty `l` oznacza letni, `z` zimowy, a `u` nieokreślony. Konkretne semestry zachowują rok akademicki.

Jeśli masz już starsze pliki `courses.json` i `offer.json`, możesz je przetworzyć offline.

```bash
python3 catalog_adapter.py --courses output/courses.json --offer output/offer.json --output output/ii.json
```

### Instytut Matematyczny

```bash
python3 -m usosweb.scrape --max-pages 20 --max-details 0 --output output/usosweb-mathematics.json
```

Ta komenda pobiera publiczną listę IM (2812) bez szczegółów. Przed pełnym pobraniem wykonaj ograniczoną próbę, sprawdź liczbę żądań i strukturę odpowiedzi. Do importu potrzebujesz wszystkich szczegółów. Poniższe polecenie dotyczy listy z 261 kursami. Ustaw `--max-details` na zweryfikowaną liczbę kursów w granicach limitu scrapera. [Instrukcja i wyniki prób](docs/data-sources/usos-uwr.md).

```bash
python3 -m usosweb.scrape --max-pages 20 --max-details 261 \
  --output "$HOME/planer-ii/im.json" --cache-dir "$HOME/planer-ii/usosweb-cache"
```

### Kontrola i import

W katalogu `planer-uwr-webapp/` sprawdź plik bez zapisu do bazy.

```bash
npm ci --no-optional --ignore-scripts --no-audit
npm run catalog:import -- --check "$HOME/planer-ii/ii.json"
```

Przy lokalnym serwerze Meteor ustaw `MONGO_URL` na adres jego osobnej bazy testowej i uruchom serwer z `METEOR_SETTINGS='{"public":{"catalogMode":"test"}}'`. W tym trybie widać ostrzeżenie o katalogu testowym. W drugim terminalu, z tym samym adresem bazy, zaimportuj przykłady.

```bash
npm run catalog:import -- --test tests/fixtures/im.json
npm run catalog:import -- --test tests/fixtures/ii.json
```

Do importu katalogu z Systemu Zapisów II użyj tej samej komendy z plikiem `$HOME/planer-ii/ii.json` zamiast przykładu. W Compose dołącz własny plik do archiwum przekazywanego kontenerowi importera i wskaż go w poleceniu `--test`.

W Compose baza jest dostępna tylko w sieci projektu. Dla lokalnego projektu uruchomionego z `.env.example` poniższy przykład w katalogu głównym sprawdza import testowy w osobnej bazie `planer_demo`. Zastąp nazwę sieci własną z `docker network ls`, jeśli projekt ma inną nazwę. Użyj danych logowania zgodnych z lokalną konfiguracją.

```bash
tar -C planer-uwr-webapp -cf - package.json package-lock.json tsconfig.json imports/domain \
  server/imports tests/catalog.ts tests/fixtures/im.json |
  docker run --rm -i --network planer-uwr_default -w /work \
    -e MONGO_URL='mongodb://mongo_user:1234@db_mongo/planer_demo?authSource=admin' \
    node:14.17-slim sh -ec 'tar -xf - && npm ci --no-optional --ignore-scripts --no-audit &&
      npm run catalog:import -- --test tests/fixtures/im.json'
```

Żeby obejrzeć ten katalog na porcie 7778, uruchom osobny kontener aplikacji z jawnym trybem testowym.

```bash
docker compose --env-file .env.example run --rm --no-deps -p 127.0.0.1:7778:7777 \
  -e ROOT_URL=http://127.0.0.1:7778/ \
  -e MONGO_URL='mongodb://mongo_user:1234@db_mongo/planer_demo?authSource=admin' \
  -e 'METEOR_SETTINGS={"public":{"catalogMode":"test"}}' backend_planer
```

Import odrzuca `partial`. Dane `unknown` mogą trafić tylko do katalogu testowego po walidacji. Aktywacja wymaga manifestu `complete` i ręcznej akceptacji dokładnej wartości `revision` z kontroli `--check`. Po zatwierdzeniu użyj `npm run catalog:import -- --active PLIK ZATWIERDZONA_REWIZJA`. Ponowne wczytanie tej samej wersji jest idempotentne. Odśwież kartę, żeby pobrać nową wersję.

## Weryfikacja i rozwój

Test przeglądarkowy buduje obraz, uruchamia tymczasową bazę, importuje przykładowe dane IM i II oraz sprawdza eksport i import w dwóch niezależnych profilach. Wymaga Dockera, Bash, curl, Pythona 3.12 i Chromium. Uruchom w katalogu głównym.

```bash
python3 -m venv /tmp/planer-e2e
source /tmp/planer-e2e/bin/activate
python3 -m pip install playwright==1.66.1
python3 -m playwright install chromium --only-shell
bash planer-uwr-webapp/tests/e2e/run.sh
```

Dane testowe obejmują trzy edycje. Wybór 11 ECTS w scenariuszu jest przykładem obsługi formularza. Test nie pobiera danych z uczelni. W środowisku CI instalacja Chromium obejmuje też biblioteki systemowe.

Pozostałe kontrole z katalogu głównego

```bash
uv run --project planer-uwr-scraping --frozen python -m unittest discover -s planer-uwr-scraping -p 'test_*.py'
docker build --check .
docker compose --env-file .env.example config -q
```

W `planer-uwr-webapp/` po instalacji zależności uruchom `npm test` z Meteor 2.16. Dla `npm run catalog:test` ustaw `CATALOG_TEST_MONGO_URL` na osobną, tymczasową instancję MongoDB 4.4. Test zapisuje dane w wydzielonej bazie.

### Poprawianie klasyfikacji

1. Porównaj identyfikator kursu z katalogiem i sylabusem. Ustal kategorię dla konkretnej wersji programu. Sam tytuł lub jednostka nie wystarcza.
2. Edytuj `classification.json` w `planer-uwr-webapp/imports/domain/programs/data/<program>/`. Pliki w `docs/programs/` są dowiązaniami. Zachowaj identyfikator z prefiksem dostawcy i udokumentuj źródło w rejestrze programu.
3. Sprawdź reguły i testy w `tests/program-data.ts`. Dodaj scenariusz dla zmienionego przypisania. Wymagania dla innego rocznika wprowadź jako nową wersję. Przed zatwierdzeniem reguł potrzebny jest przegląd człowieka.

[Rejestr ISIM](docs/programs/isim/source-register.md) · [Rejestr Informatyki](docs/programs/informatyka-inzynierska/source-register.md) · [Raport testów i ograniczenia](docs/implementation-status.md)
