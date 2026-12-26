# Planer ISIM — plan rozwoju i specyfikacja wykonawcza dla Codex

**Status:** plan do wykonania; żadna z opisanych niżej funkcji nie jest jeszcze potwierdzona jako zaimplementowana.  
**Punkt odniesienia:** archiwum `planer-uwr-bez-logowania.zip` dostarczone 17.12.2026.  
**Cel:** rozwinąć planer informatyki do planera ISIM UWr, który łączy katalog informatyczny i matematyczny, pozwala samodzielnie układać semestry bez konta oraz oblicza postęp względem wersjonowanych wymagań programu ISIM.

---

## 0. Zasady nadrzędne dla wszystkich agentów

1. Traktuj aktualny kod, testy, dokumentację i wyniki uruchomionych komend jako źródło prawdy. Ten dokument opisuje cel, a nie stan wykonania.
2. Nie przepisuj aplikacji od zera. W pierwszej wersji zachowaj istniejący Meteor + React + TypeScript + MongoDB + Python/Scrapy.
3. Nie mieszaj przebudowy modelu domenowego z dużą aktualizacją Meteora/Node/MongoDB. Modernizację runtime'u zaplanuj osobno po dodaniu testów regresyjnych.
4. Nie zgaduj danych programu ISIM. Wymagania, ekwiwalencje, limity wariantów i ECTS muszą być pozyskane z oficjalnych dokumentów właściwych dla rocznika studenta, zapisane z pochodzeniem i ręcznie zweryfikowane przed oznaczeniem reguł jako oficjalne.
5. Katalog USOS UWr pobieraj z publicznego HTML USOSweb zgodnie ze sprawdzoną paginacją z PR002b. Snapshot potwierdzony przez użytkownika dotyczy wyłącznie stanu z 2026-12-20; każde nowe pobranie musi ponownie raportować paginację, liczby i kompletność.
6. Nie zapisuj sekretów, haseł ani danych osobowych do repozytorium. Publiczny scraper HTML ma używać HTTPS, ograniczonej częstotliwości, cache i wyłącznie publicznie dostępnych stron; nie omijaj logowania, CAPTCHA ani kontroli dostępu.
7. Nie usuwaj działającej obsługi informatyki. Planer ma obsługiwać co najmniej istniejące programy informatyczne oraz nowy ISIM.
8. Nie dopisuj `courseType`/`effects` USOS-owym przedmiotom na siłę. Klasyfikacja programu jest warstwą lokalną, niezależną od surowych danych źródłowych.
9. Nie traktuj braku ECTS, informacji o egzaminie lub semestrze jako zera albo wartości domyślnej. Używaj `unknown`/`null` i wyjaśniaj, czego brakuje.
   Warianty ECTS ze źródła przypisuj do edycji kursu, a wybór zapisuj na konkretnym wpisie planu. Nie przypisuj opcji automatycznie do ISIM, Informatyki ani innego programu; bez wyboru ECTS ma stan `unknown`.
10. Nie uruchamiaj `git push`, merge do `main`, deployu, operacji na produkcyjnej bazie, usuwania danych ani działań wymagających sekretów bez jawnej zgody użytkownika.
11. Pracuj małymi PR-ami. Po każdym etapie aktualizuj `docs/implementation-status.md` (utwórz go w PR 1) i raportuj komendy wraz z rzeczywistymi wynikami.
12. Przy równoległej pracy agentów: równolegle wolno prowadzić analizę read-only. Równoległe edycje kodu wyłącznie w osobnych Git worktrees. Nie pozwalaj kilku agentom edytować tego samego checkoutu.

## 1. Audyt punktu wyjścia

### 1.1. Fakty z dostarczonego archiwum

- Repozytorium w ZIP-ie ma katalog główny `planer-uwr-main/`; archiwum **nie zawiera katalogu `.git`**. Przed tworzeniem branchy trzeba więc utworzyć repozytorium Git albo sklonować upstream i zastosować patch bez logowania.
- Frontend/backend: Meteor release 2.16 (instalowany przez pakiet npm `meteor@2.16.0`), React 17, TypeScript 4.1, MongoDB, Minimongo, `zod` w wersji beta 2. Korekta identyfikatora release wynika z błędu Docker build: `METEOR@2.16.0` nie jest rozpoznawane przez Meteor tool; poprawny identyfikator to `METEOR@2.16`.
- Runtime w `Dockerfile`: obraz buildera `node:14.17-slim`; `docker-compose.yml` używa `mongo:4.4`. To stary zestaw technologiczny. Nie aktualizuj go w tych samych PR-ach co ISIM; utwórz osobny etap modernizacji po stabilizacji testów.
- Scraper informatyki jest w `planer-uwr-scraping/`, używa Scrapy i zapisuje `courses.json` oraz `offer.json`.
- `imports/api/courses.ts` ma obecnie jeden liczbowy `id` i pola związane z informatyką: `courseType`, `effects`, `tags`, `owner`, `recommendedForFirstYear`, `source`, `semester`.
- W MongoDB jest unikalny indeks `{ id: 1 }`; taki indeks nie wystarczy po połączeniu kilku dostawców, ponieważ różni dostawcy mogą mieć te same identyfikatory.
- `imports/api/plans.ts` trzyma plany w klienckiej kolekcji Minimongo (`new Mongo.Collection(null)`) i zapisuje je do `localStorage` pod kluczem `planer-uwr:plans:v1`.
- Obecny wpis przedmiotu w planie ma `id` + `source` (`courses`, `offer`, `custom`), więc nie rozróżnia przyszłych dostawców USOS/II na poziomie trwałego, globalnego identyfikatora.
- `imports/api/rulesets.ts` dopuszcza selektory tylko po `courseType` i `effects`. `server/rules.ts` zawiera reguły informatyczne.
- `ListingWrapper.tsx` ma listę semestrów wpisaną na sztywno i `limit: 20`.
- `server/main.ts` importuje dane tylko wtedy, gdy kolekcja `Courses` jest pusta. `server/import.ts` wstawia rekordy przez `insert`, bez idempotentnego upsertu i bez wersjonowania importu.
- `tests/main.ts` zawiera tylko podstawowe testy środowiska/nazwy pakietu. Nie ma widocznej w `package.json` komendy lint/typecheck/build/test jednostkowy poza `meteor test`.

### 1.2. Pliki, które agent musi przeczytać przed implementacją

- `planer-uwr-webapp/imports/api/courses.ts`
- `planer-uwr-webapp/imports/api/plans.ts`
- `planer-uwr-webapp/imports/api/rulesets.ts`
- `planer-uwr-webapp/server/import.ts`
- `planer-uwr-webapp/server/main.ts`
- `planer-uwr-webapp/server/rules.ts`
- `planer-uwr-webapp/imports/ui/pages/PlanPage/Listing/ListingWrapper.tsx`
- `planer-uwr-webapp/imports/ui/pages/PlanPage/RulesetSummary.tsx`
- `planer-uwr-webapp/imports/ui/pages/PlanPage/CourseWrapper.tsx`
- `planer-uwr-webapp/imports/ui/pages/UserLandingPage/`
- `planer-uwr-scraping/`
- `Dockerfile`, `docker-compose.yml`, `.env.example`, `.github/workflows/`

Nie zakładaj, że powyższy audyt pozostaje prawdziwy po zmianach użytkownika. Zweryfikuj live checkout.

---

## 2. Cele produktu i zakres

### 2.1. MVP ISIM

1. Jedna aplikacja obsługuje program ISIM oraz zachowane programy informatyczne.
2. Katalog łączy co najmniej istniejące źródło Instytutu Informatyki i publiczne dane z oferty Instytutu Matematycznego w USOSweb UWr.
3. Przedmioty są wyszukiwalne według nazwy, semestru/edycji, źródła, dyscypliny i lokalnych tagów.
4. Student może zbudować plan bez logowania. Plany są lokalne w przeglądarce; eksport/import JSON umożliwia backup i przenoszenie.
5. Każdy przedmiot w planie wskazuje stabilny `courseUid`, a nie liczbowy ID lokalny dla dostawcy.
6. Wymagania ISIM są wersjonowane i oceniane przez niezależny, testowalny silnik reguł.
7. Planer pokazuje, które kryteria są spełnione, niespełnione albo nie mogą zostać ocenione z powodu brakujących danych.
8. Żaden brak metadanych z USOS nie może samoczynnie oznaczać zaliczenia wymagania.

### 2.2. Poza zakresem MVP

- Logowanie, konta, synchronizacja planów między urządzeniami i backendowe przechowywanie prywatnych planów.
- Automatyczne pobieranie ocen, historii zaliczeń, danych studenta lub danych wymagających OAuth.
- Układanie planu zajęć z godzinami i wykrywanie kolizji w grafiku (osobny etap; dane grup mogą być niekompletne).
- Automatyczne rozstrzyganie decyzji tutora/indywidualnych zgód.
- Pełna przebudowa UI albo migracja z Meteora do innego frameworka.
- Obsługa wielu uczelni; adapter USOS ma być konfigurowalny, ale wdrożenie obejmuje UWr.

---

## 3. Zweryfikowane fakty USOSweb i strategia scrapowania HTML

### 3.1. Wybrane źródło

Źródłem katalogu USOS UWr dla MVP jest publiczny katalog HTML:

```text
https://usosweb.uwr.edu.pl/kontroler.php?_action=katalog2%2Fprzedmioty%2FszukajPrzedmiotu
```

To świadoma zmiana koncepcji po PR002b. API pozostaje udokumentowane historycznie w `docs/data-sources/usos-uwr.md`, ale nie jest zależnością implementacyjną PR005. Nie dodawaj klienta USOS API ani nie próbuj ponownie zgadywać hosta API w ramach tego zakresu.

### 3.2. Co wykazał PR002b

Pełna próba z 2026-12-20 użyła publicznej paginacji HTML z limitem 500 rekordów na stronę. Wykonała 41 sekwencyjnych GET-ów, wszystkie zwróciły HTTP 200; zebrała 20 209 unikalnych kodów, doszła do strony końcowej i nie wykryła duplikatów kodów między stronami. Użytkownik potwierdził kompletność tego zaobserwowanego snapshotu. Potwierdzenie nie przenosi się automatycznie na późniejsze uruchomienia.

Probe odczytał listę kodów i nazw oraz sygnały paginacji. Nie dowodzi jeszcze, że strony szczegółów można stabilnie sparsować dla wszystkich rekordów, ani że późniejszy crawl szczegółów będzie kompletny. PR005 weryfikuje to dla Instytutu Matematycznego. Na próbce Analizy matematycznej 1 strona szczegółów zawierała kursowe wartości ECTS `0 LUB 5.00 LUB 11.00 (w zależności od programu)`, kilka cykli semestralnych, godziny i zaliczenie. Tych warunkowych wartości nie wolno spłaszczać do jednego ECTS; canonical ECTS pozostaje `unknown`. Nie twórz fałszywych szczegółów kursów ani ECTS.

### 3.3. Wymogi scrapera

PR005 obejmuje tylko ofertę Instytutu Matematycznego: strona jednostki wskazuje kod `2812`, a publiczna akcja `method=faculty_organized&jed_org_kod=2812` zwróciła tytuł „Oferta przedmiotowa jednostki Instytut Matematyczny”. Opisy przedmiotów innych jednostek są niekompatybilne z tym importerem i muszą być odrzucone po nazwie/kodzie jednostki.

1. Używaj wyłącznie publicznych stron HTTPS i ogranicz się do tego samego hosta przy przekierowaniach.
2. Przechodź listę stron sekwencyjnie, waliduj URL kolejnej strony, monotoniczny offset (`tabef26_offset` w zaobserwowanej odpowiedzi), limit, status HTTP i zakończenie paginacji. Nie zakładaj, że parametr tabeli zawsze ma nazwę `tab0350`.
3. Odróżnij kompletność listy od kompletności pobranych szczegółów. Manifest ma zawierać osobne liczniki i błędy dla obu etapów; brak dowodu oznacza `unknown` lub `partial`.
4. Zapisuj stabilny kod/identyfikator, nazwę, URL źródłowy i tylko te pola szczegółów, które scraper rzeczywiście odczytał. ECTS, semestr/edycja i egzamin bez potwierdzonych danych są `unknown`/`null`.
5. Ustaw jawny User-Agent, timeout, retry z backoffem, cache, niską współbieżność i opóźnienie co najmniej 1 s między żądaniami. Nie uruchamiaj wielkiego crawl’u przy starcie aplikacji.
6. Sprawdź warunki użycia i atrybucję przed publiczną redystrybucją opisów. Ogranicz przechowywanie długich opisów do minimum potrzebnego aplikacji.
7. Zachowaj ostatni poprawny snapshot. Nie promuj wyników partial do kompletnego katalogu i nie traktuj deklarowanego licznika HTML jako niezależnego dowodu.

### 3.4. Historyczne discovery API

PR002 wykazał, że host API `usosapps.uni.wroc.pl` nie rozwiązywał się w badanym środowisku, a ścieżka `/services/fac/search` na hoście WWW zwróciła HTTP 404. Szczegóły dokumentacji API i wykonanych prób pozostają w `docs/data-sources/usos-uwr.md` jako kontekst historyczny. Nie uzasadniają one użycia API w MVP.

## 4. Architektura docelowa

### 4.1. Ogólny przepływ

```mermaid
flowchart TD
  subgraph Sources[Źródła]
    II[Scrapy: oferta Instytutu Informatyki]
    USOS[Publiczny HTML USOSweb UWr]
    Manual[Kontrolowane poprawki / ręczny import]
  end

  subgraph Ingestion[Ingestion offline]
    IIAdapter[II adapter + walidacja]
    USOSAdapter[Scraper HTML + adapter]
    Snapshot[Raw snapshots + manifest]
    Normalize[Normalizacja + deduplikacja]
  end

  subgraph Storage[Backend katalogowy]
    Mongo[(MongoDB)]
    Courses[Course]
    Editions[CourseEdition]
    Terms[AcademicTerm]
    Provenance[ImportRun / SourceMetadata]
  end

  subgraph Domain[Domena programu]
    Classifications[Program course classifications]
    Programs[StudyProgram + version]
    Engine[Pure requirement evaluator]
  end

  subgraph Client[Frontend]
    Catalog[Wiel źródłowy katalog]
    Planner[Plan semestrów: localStorage]
    Summary[Postęp wymagań ISIM]
    Backup[Import / export JSON]
  end

  II --> IIAdapter
  USOS --> USOSAdapter
  Manual --> Normalize
  IIAdapter --> Snapshot
  USOSAdapter --> Snapshot
  Snapshot --> Normalize
  Normalize --> Mongo
  Mongo --> Courses
  Mongo --> Editions
  Mongo --> Terms
  Mongo --> Provenance
  Courses --> Catalog
  Editions --> Catalog
  Terms --> Catalog
  Classifications --> Engine
  Programs --> Engine
  Courses --> Engine
  Editions --> Engine
  Planner --> Engine
  Engine --> Summary
  Planner --> Backup
```

### 4.2. Granice odpowiedzialności

**Ingestion** (Python w `planer-uwr-scraping/`): sieć, pobieranie, retry, cache, raw snapshots, walidacja źródeł, normalizacja do plików JSON. Nie zna UI ani reguł konkretnego rocznika.

**Catalog backend** (Meteor server): import zwalidowanego snapshotu do MongoDB, indeksy, publikacje read-only, status ostatniego importu. Nie odpytuje USOS per request użytkownika.

**Domain** (czysty TypeScript, bez Meteor/React): typy przedmiotów, semestrów, programów, klasyfikacji i czysty evaluator wymagań. Ma być testowalny przez proste testy jednostkowe.

**Plans** (frontend-only): plan studenta w Minimongo + localStorage. Nie wymaga konta. Przechowuje referencje do Course/Edition, nie kopie całych danych katalogowych.

**UI** (React): wyszukiwanie/filtry, przeciąganie między semestrami, podsumowanie reguł, źródła/pochodzenie i obsługa niepełnych danych.

### 4.3. Docelowy układ katalogów (propozycja)

Nie przenoś wszystkich plików od razu. Wprowadzaj struktury stopniowo:

```text
planer-uwr-main/
  AGENTS.md
  ROADMAP.md
  docs/
    implementation-status.md
    decisions/
    data-sources/usos-uwr.md
    programs/isim/
      README.md
      source-register.md
      rules-v1.json
  planer-uwr-scraping/
    spiders/                         # istniejący Scrapy dla II
    usos/
      client.py
      spider.py
      normalize.py
      schemas.py
      fixtures/
    common/
      manifest.py
      validation.py
    output/
      .gitkeep
  planer-uwr-webapp/
    imports/
      domain/
        catalog/
          course.ts
          course-edition.ts
          academic-term.ts
          identifiers.ts
        programs/
          schema.ts
          requirement-types.ts
          evaluator.ts
          explanations.ts
        plans/
          schema.ts
          migrations.ts
      api/
        courses.ts                 # Meteor collections/publications
        courseEditions.ts
        academicTerms.ts
        rulesets.ts                # może zachować nazwę przez etap migracji
        plans.ts                   # kliencka kolekcja + storage
      ui/
        pages/...
    server/
      imports/
        import-catalog.ts
        import-manifest.ts
      main.ts
    tests/
      domain/
      integration/
```

### 4.4. Konfiguracja

- `USOSWEB_BASE_URL=https://usosweb.uwr.edu.pl` jako konfiguracja ingestion; ścieżka katalogu ma być ustawiana centralnie.
- Paginacja ma bazować na linkach/atrybutach rzeczywiście odczytanych z HTML i walidowanych względem hosta źródła; nie hardcoduj listy 41 stron ani liczności 20 209 jako stałych bieżącego katalogu.
- Pliki importu mają jawny format i wersję schema.
- Nie trzymaj wygenerowanych pełnych danych źródłowych w Git bez oceny praw do redystrybucji; fixture testowe powinny być małe, anonimizowane (tu nie ma danych osobowych), i zgodne z warunkami źródła.

---

## 5. Docelowy model danych

### 5.1. `Course` — stabilny byt przedmiotu

```ts
interface Course {
  uid: string;                  // np. "uwr-usos:12345" albo "ii-enrolment:987"
  provider: 'uwr-usos' | 'ii-enrolment' | 'manual';
  externalId: string;
  names: { pl?: string; en?: string };
  description?: { pl?: string; en?: string };
  url?: string;
  facultyIds?: string[];
  disciplineHints?: Array<'mathematics' | 'computer-science' | 'general' | 'humanities' | 'language'>;
  importedAt: string;
  sourceUpdatedAt?: string;
  rawReference?: string;        // ścieżka / ID snapshotu, nie inline cały raw JSON
}
```

`disciplineHints` są jedynie podpowiedziami pochodzącymi ze źródła. Nie są automatycznie równoważne klasyfikacji ISIM.

### 5.2. `CourseEdition` — konkretna oferta w terminie

```ts
interface CourseEdition {
  uid: string;                  // `${courseUid}@${termId}` lub bardziej precyzyjny identyfikator edycji
  courseUid: string;
  termId: string;
  status?: 'offered' | 'not-offered' | 'unknown';
  ects: {
    sourceStatus: 'reported' | 'not-reported' | 'unparsed';
    // SourceStatus describes extraction only, not which value applies to a
    // student's program. Applicability remains unknown until selected per plan entry.
    // Exact alternatives observed for this edition. Preserve raw labels and
    // source provenance; never infer a program-to-option mapping.
    options?: Array<{
      id: string;
      value: number;
      rawLabel?: string;
      provenance: 'ii-offer' | 'usos-html' | 'manual-verified';
      confidence: 'verified' | 'estimated';
      sourceUrl?: string;
    }>;
    rawValue?: string;
  };
  exam?: boolean | null;
  hours?: {
    lecture?: number | null;
    exercises?: number | null;
    laboratory?: number | null;
    seminar?: number | null;
    other?: number | null;
  };
  classTypes?: string[];
  sourceUrl?: string;
  lastSeenAt: string;
}
```

Warianty ECTS pochodzą ze źródła i dotyczą konkretnej edycji. Zachowuj ich dokładny tekst, URL i proweniencję; dopuszczaj wartości dziesiętne. Wartość `(brak)` oznacza `unknown` bez opcji. Samo wystąpienie jednej lub kilku wartości w USOS nie rozstrzyga, która dotyczy programu studenta, więc nie ustawiaj automatycznie wyboru planu. Wartość ręczna należy do wpisu planu i nie zmienia katalogu.

### 5.3. `AcademicTerm`

```ts
interface AcademicTerm {
  uid: string;                  // np. "uwr-usos:2026L"
  provider: 'uwr-usos' | 'ii-enrolment' | 'manual';
  externalId: string;
  name: string;
  academicYear?: string;
  semester?: 'winter' | 'summer' | 'other';
  startDate?: string;
  endDate?: string;
  orderKey?: number;
  active?: boolean;
}
```

Semestr UI ma wynikać z danych, nie z tablicy wpisanej w `ListingWrapper.tsx`.

### 5.4. Klasyfikacje względem programu

Dane źródłowe i klasyfikacja programu to dwa różne byty:

```ts
interface ProgramCourseClassification {
  programVersionId: string;
  courseUid: string;
  categories: string[];         // np. "isim.mathematics", "isim.required.math"
  variants?: string[];          // np. advanced/basic
  verifiedBy?: string;          // osoba/rola, nie dane logowania
  verifiedAt?: string;
  sourceReference: string;      // dokument i strona/tabela
  notes?: string;
}
```

Tę warstwę można uzupełniać ręcznie. Nie klasyfikuj przedmiotu jako matematyczny wyłącznie na podstawie nazwy jednostki, jeśli istnieją wyjątki.

### 5.5. Stabilne identyfikatory

- Każdy kurs ma `uid` tekstowe z namespace dostawcy: `uwr-usos:<externalId>`, `ii-enrolment:<externalId>`, `manual:<uuid>`.
- Nie używaj już globalnego unikalnego indeksu tylko na `{ id: 1 }`.
- Indeksy: `{ uid: 1 } unique`, `{ provider: 1, externalId: 1 } unique`, `{ termId: 1 }`, `{ courseUid: 1, termId: 1 } unique`.
- Backend importuje idempotentnie przez upsert po `uid`.

### 5.6. Plany i migracja localStorage

- `CourseEntry` w planie zawiera `courseUid` i opcjonalnie `editionUid`/`termId`; nie przechowuje dostawcy jako luźnej wartości enum.
- Każdy wpis planu może przechowywać własny `ectsSelection`: wybraną opcję `CourseEdition` albo wartość ręczną z proweniencją. To wybór użytkownika dla tego wpisu, nie globalna zmiana kursu; dwa wpisy tego samego kursu mogą mieć różne wartości.
- Brak wyboru ECTS pozostaje jawnie nieznany. Nie zapisuj go jako 0 ani nie wybieraj po nazwie programu. Sumy i ewaluator używają wyłącznie jawnie wybranych wartości; brak wyboru przy progu ECTS daje `unknown`/ręczną weryfikację.
- Nie kopiuj pełnego rekordu przedmiotu do planu. UI rozwiązuje `courseUid` do aktualnego katalogu, a historyczne/nieobecne kursy pokazuje jako unresolved item z zachowaną nazwą snapshotową, jeśli ją zapisano.
- Nowy klucz: `planer-uwr:plans:v2`.
- Zaimplementuj walidowane migracje `v1 -> v2`; zachowaj stary zapis aż migracja zakończy się sukcesem. Najpierw wykonaj backup starego JSON do dodatkowego klucza albo pliku; nie usuwaj danych v1.
- Eksport/import ma mieć `format`, `schemaVersion`, `exportedAt`, `programVersionId` i `plans`. Import ma mieć tryb scalania/duplikaty i komunikaty o nierozpoznanych kursach.
- Obsłuż limity localStorage i zgłoś użytkownikowi błąd zapisu; nie pokazuj fałszywego komunikatu o automatycznym zapisie.

---

## 6. Silnik wymagań studiów

### 6.1. Dlaczego trzeba go wydzielić

Obecny `Ruleset` jest selektorem pól informatycznych (`courseType`, `effects`). Program ISIM wymaga łączenia przedmiotów obowiązkowych, odpowiedników, wariantów podstawowych/zaawansowanych, limitów liczby zamienników oraz progów ECTS w kategoriach. Nie próbuj rozbudować starego selektora o kolejne numery. Zachowaj stare reguły informatyki przez adapter kompatybilności, a nowy silnik zaprojektuj jako czysty moduł domenowy.

### 6.2. Deklaratywne rodzaje wymagań

Minimalny zestaw, który ma obsłużyć MVP:

- `required-course`: wymagany konkretny kurs;
- `one-of`: co najmniej jeden z kursów w grupie odpowiedników;
- `course-count-min`: minimalna liczba przedmiotów z kategorii/zestawu;
- `ects-min`: minimum ECTS dla kategorii;
- `exam-ects-min`: minimum ECTS z kursów egzaminowanych w kategorii;
- `variant-count-max`: maksymalna liczba zaliczonych przedmiotów w wariancie podstawowym;
- `ects-total-min`: łączny próg ECTS;
- `manual-module`: wymaganie zatwierdzane ręcznie (np. tutor/egzamin dyplomowy), jeśli nie ma wiarygodnego źródła w katalogu.

Każda reguła ma `id`, `title`, `description`, `severity`, `sourceReference`, `appliesToCohorts`, opcjonalny `groupId` i strukturę danych potrzebną do ewaluacji.

### 6.3. Wynik ewaluacji

Każda reguła zwraca:

```ts
type RequirementStatus = 'fulfilled' | 'not-fulfilled' | 'unknown' | 'manual-review';
interface RequirementResult {
  requirementId: string;
  status: RequirementStatus;
  actual?: number;
  expected?: number;
  contributingCourseUids: string[];
  missingData: string[];
  explanation: string;
  sourceReference: string;
}
```

Brak danych nie może być traktowany jako spełnienie ani niespełnienie automatyczne. Podsumowanie ogólne ma odróżniać „nie spełniasz” od „nie da się ocenić”.

### 6.4. Wersjonowanie programu

- `StudyProgram`: `id`, `name`, `degreeLevel`, `durationSemesters`.
- `StudyProgramVersion`: `id`, `programId`, `validFrom`, `validTo?`, `cohortStartYears`, `rules`, `sourceDocuments`, `status: draft | verified | retired`.
- Wersja reguł przypisana jest do rocznika studenta, a nie zawsze do aktualnego roku akademickiego.
- Zmiana oficjalnego programu tworzy nową wersję; nie nadpisuj wymagań studentów ze starszych roczników.
- `sourceDocuments` przechowuje URL, tytuł dokumentu, datę, wersję/uchwałę, strony/tabele i status weryfikacji.

### 6.5. ISIM — wymagania do weryfikacji, nie do zgadywania

Oficjalna strona WMI opisuje ISIM jako 3-letni licencjat prowadzony wspólnie przez Instytut Informatyki i Instytut Matematyczny, z indywidualnie projektowaną ścieżką i opieką tutorską. Wskazuje też, że studenci mają zaliczyć podstawowe przedmioty matematyczne i informatyczne, a poza nimi wybierają zajęcia z obu instytutów.

Na stronie dostępny jest program studiów obowiązujący od 2022 r. Dokument ten jest punktem wyjścia, ale agent ma zweryfikować, czy obejmuje rocznik 2025 i czy istnieją późniejsze zmiany/uchwały. Nie wolno uznać samego faktu, że PDF jest dostępny na stronie, za dowód aktualności dla konkretnego studenta.

Przykłady konstrukcji wymagań widoczne w dokumencie programu: 6 semestrów, minimum 210 ECTS, obowiązkowe przedmioty informatyczne i matematyczne, alternatywy między wybranymi kursami oraz ograniczenia dotyczące liczby podstawowych wariantów. Trzeba przepisać wszystkie tabele i warunki z dokumentu, a następnie zweryfikować je dla właściwego rocznika.

Przed zakodowaniem `StudyProgramVersion` agent musi przygotować `docs/programs/isim/source-register.md` z mapowaniem każdej reguły na konkretną stronę/tabelę dokumentu. Reguły pozostają `draft`, dopóki człowiek nie zatwierdzi tego rejestru.

### 6.6. Ręczna weryfikacja

Dodać w dokumentacji prosty proces dla opiekuna projektu: poprawianie klasyfikacji przedmiotu, wariantu, ECTS i ekwiwalencji w pliku danych/konfiguracji wraz z uzasadnieniem i źródłem. Nie budować panelu admina w MVP.

---

## 7. UI i zachowanie planera

### 7.1. Katalog

- Domyślnie pokazuj wszystkie dostępne przedmioty z możliwością filtrowania.
- Filtry: tekst, źródło (`Wszystkie`, `Informatyka`, `USOS`), dyscyplina, semestr/edycja, typ zajęć, egzamin, ECTS (tylko znane wartości).
- Semestry generuj z `AcademicTerm`/`CourseEdition`, sortuj według `orderKey`/dat. Nie trzymaj aktualnych semestrów w stałej tablicy.
- Usuń arbitralny `limit: 20`; wprowadź paginację/limit batcha z przyciskiem „pokaż więcej” albo wirtualizację, zależnie od rzeczywistej wielkości katalogu.
- Karta kursu pokazuje źródło, link źródłowy, status oferty, poziom pewności ECTS i oznaczenia dyscypliny.
- Kurs spoza programu można dodać do planu, ale nie powinien automatycznie zwiększać kategorii wymagań bez klasyfikacji.

### 7.2. Plan

- Zachowaj przeciąganie między semestrami.
- Użytkownik może wybrać wariant źródłowy ECTS albo wpisać własną wartość dla konkretnego wpisu planu; zachowaj informację, czy pochodzi z opcji źródłowej czy z ręcznego wpisu.
- Suma ECTS per semestr i ogółem liczy tylko wpisy z jawnym wyborem; obok pokaż liczbę wpisów bez wybranego ECTS.
- Nie usuwaj wpisów planu, jeśli kurs zniknie z aktualnego katalogu. Pokaż stan „kurs nieobecny w najnowszym imporcie”.
- Umożliwiaj dodawanie kursu własnego, ale oznacz go jako ręczny i wymagaj podania źródła/ECTS lub statusu niezweryfikowanego.

### 7.3. Panel wymagań

- Grupuj reguły według modułów programu i kategorii.
- Dla każdej reguły pokaż `spełnione`, `niespełnione`, `brak danych` albo `wymaga decyzji tutora`.
- Kliknięcie reguły pokazuje kursy, które do niej wliczono, i objaśnienie.
- Wyświetl wersję programu/rocznik, którego dotyczą reguły.
- Wyświetl ostrzeżenie, że planer wspiera planowanie i nie zastępuje oficjalnej decyzji tutora/dziekanatu.

---

## 8. Testy, CI i jakość

### 8.1. Zanim rozpocznie się refaktor

- Ustal rzeczywiste komendy start/test/build na aktualnym checkout.
- Zbuduj projekt w tym samym środowisku co użytkownik (Docker), zapisz pełne logi.
- Dodaj testy do istniejącego stosu zamiast bezrefleksyjnie aktualizować framework testowy.
- Rozszerz `.github/workflows/` o: walidację Python, testy Python, TypeScript/testy domenowe, build Docker (jeśli CI ma na to zasoby).
- Nie deklaruj, że build działa, jeśli nie uruchomiono go i nie zapisano kodu wyjścia.

### 8.2. Testy scrapera HTML USOSweb

- Fixture tests parsera listy i stron szczegółów, w tym brakujących pól i zmiany markup.
- Test paginacji HTML: offsety monotoniczne, limit, URL następnej strony, koniec listy i blokada przekierowań poza host.
- Test duplikatów, błędnych kodów i rozdzielenia kompletności listy od szczegółów.
- Test HTTP 4xx/5xx, timeoutów, retry/backoff i ograniczeń częstości bez wykonywania dużego crawl’u.
- Test manifestu: `partial`/`unknown` nie może zastąpić aktywnego kompletnego snapshotu.
- Oddziel deterministyczne testy offline od ręcznego, ograniczonego smoke testu online; pełny crawl wymaga jawnego uruchomienia i raportu.

### 8.3. Testy modelu i reguł

- Walidacja każdego rodzaju kursu, edycji, terminu, klasyfikacji, wersji programu.
- Kolizje identyfikatorów z dwóch źródeł.
- Upsert idempotentny.
- ECTS missing/estimated/verified.
- Wymagane kursy i wszystkie warianty odpowiedników.
- Limit wariantów podstawowych.
- Progi ECTS, ECTS egzaminacyjne i kategorie.
- Stan unknown przy brakującym ECTS/klasyfikacji.
- Wersje reguł dla różnych roczników.

### 8.4. Testy planu i migracji

- `v1 -> v2` ze wszystkimi źródłami `courses`, `offer`, `custom`.
- Uszkodzony zapis v1 nie może skasować kopii.
- Export/import round trip.
- Import dwukrotny i rozwiązywanie duplikatów.
- Kurs nieobecny w katalogu po imporcie nadal zachowuje się poprawnie.
- Wpis planu może nie mieć wyboru ECTS, wybrać opcję źródłową albo mieć wartość ręczną; różne wpisy tego samego kursu zachowują niezależne wybory.
- Migracja i export/import zachowują wybór/proweniencję, a brak wyboru pozostaje unknown.

### 8.5. Testy UI/e2e

Minimum: utworzenie planu ISIM, znalezienie przedmiotu matematycznego z USOS, dodanie go do semestru, przeniesienie, usunięcie, eksport, wyczyszczenie stanu testowego i import, pokazanie postępu wymagań.

---

## 9. Plan branchy i dokładna kolejność merge'ów

### 9.1. Reguła bazowa

Branch `main` ma być zielonym, możliwym do uruchomienia punktem wyjścia zawierającym już wersję bez logowania. Ponieważ ZIP nie zawiera `.git`, najpierw trzeba przygotować właściwe repozytorium Git (instrukcja w `REPO_SETUP.md`). Nie zakładaj, że publiczny `main` na GitHubie ma już patch bez logowania.

Każdy branch: mały scope, jeden PR, testy, review, squash merge. Branch startuje z najnowszego `main`, chyba że zależność poniżej wskazuje inaczej. Po merge następny branch jest aktualizowany przez rebase/checkout latest `main`.

### 9.2. Kolejność PR-ów

| PR | Branch | Cel | Główne obszary | Zależności |
|---:|---|---|---|---|
| 001 | `chore/baseline-ci-and-status` | Potwierdzić build/test, dodać CI i log statusu, zachować aktualne zachowanie | `.github/workflows`, testy, `docs/` | Start z `main` |
| 002 | `spike/usos-api-discovery` | Udowodnić sposób wyszukiwania jednostek i kompletność katalogu USOS UWr; raport + fixtures | `planer-uwr-scraping/usos_probe/`, `docs/data-sources/` | PR 001 |
| 002a | `spike/usosweb-html-discovery` | Sprawdzić ograniczonym probe’em publiczną paginację HTML katalogu USOSweb jako alternatywę dla niedostępnego hosta API | `planer-uwr-scraping/usos_probe/`, `docs/data-sources/` | PR 002 |
| 002b | `spike/usosweb-full-enumeration` | Spróbować przejść wszystkie strony publicznego katalogu HTML z kontrolą paginacji, liczności i ograniczeń żądań | `planer-uwr-scraping/usos_probe/`, `docs/data-sources/` | PR 002a |
| 003 | `feat/catalog-domain-v2` | Dodać source-qualified Course, CourseEdition, AcademicTerm i import manifest; kompatybilność wsteczna | `imports/domain/catalog/`, `imports/api/`, walidatory | PR 002, 002a i 002b zaakceptowane; kontrakt na podstawie raportów |
| 004 | `feat/ii-catalog-adapter-v2` | Przekształcić istniejący output Scrapy II do wspólnego modelu | `planer-uwr-scraping/`, fixtures | PR 003 |
| 005 | `feat/usosweb-html-scraper` | Dodać scraper publicznej oferty Instytutu Matematycznego (unit code 2812), parsujący listę/opis/stronę przedmiotu i idempotentny eksport canonical JSON z manifestem | `planer-uwr-scraping/usosweb/`, fixtures, `docs/data-sources/` | PR 002b + PR 003 |
| 006 | `feat/catalog-import-pipeline` | Walidacja manifestu i atomowy upsert do MongoDB; indeksy provider/uid; zachowanie ostatniego kompletnego katalogu oraz surowych wariantów ECTS | `server/imports/`, `imports/api/`, testy integracyjne | PR 004 + PR 005 |
| 007 | `feat/plan-schema-v2` | Zmienić referencje planu na `courseUid`; migracja localStorage v1; export/import v2; per-entry wybór ECTS | `imports/domain/plans/`, `imports/api/plans.ts`, landing page | PR 003 |
| 008 | `feat/program-requirement-engine` | Czysty evaluator deklaratywnych reguł i adapter starych informatycznych rulesets; liczyć tylko jawnie wybrane ECTS wpisów planu | `imports/domain/programs/`, testy domenowe | PR 003 + PR 007 |
| 009 | `feat/isim-program-v1` | Wprowadzić draft reguł ISIM z pełnym rejestrem źródeł i testami; status `draft` do akceptacji | `docs/programs/isim/`, `imports/domain/programs/` | PR 008 + ręczna weryfikacja dokumentu |
| 010 | `feat/catalog-multisource-ui` | Multi-source search, dynamiczne semestry, brak arbitralnego limitu 20, oznaczenia pochodzenia i wybór ECTS na wpisie planu | `imports/ui/pages/PlanPage/Listing/`, `CourseWrapper`, CSS | PR 006 + PR 007 |
| 011 | `feat/isim-requirements-ui` | Widok wymagań, status fulfilled/not-fulfilled/unknown/manual-review, wyjaśnienia | `RulesetSummary`, nowy panel UI | PR 009 + PR 010 |
| 012 | `test/isim-e2e-and-docs` | E2E, scenariusz demo, instrukcja instalacji/importu, raport końcowy | `tests/`, docs, CI | PR 006–011 |
| 013 | `chore/runtime-modernization-spike` | Osobna analiza aktualizacji Meteor/Node/Mongo i plan migracji bez zmiany MVP | Dockerfile, compose, ADR | Po PR 012; osobna decyzja |

### 9.3. Graf zależności

```mermaid
flowchart TD
  MAIN[main: no-login baseline]
  P1[001 baseline + CI]
  P2[002 USOS discovery]
  P2a[002a USOSweb HTML discovery]
  P2b[002b USOSweb full enumeration]
  P3[003 catalog domain v2]
  P4[004 II adapter]
  P5[005 USOSweb HTML scraper]
  P6[006 import pipeline]
  P7[007 plan schema v2]
  P8[008 rules engine]
  P9[009 ISIM rules v1]
  P10[010 multisource UI]
  P11[011 ISIM requirements UI]
  P12[012 E2E + docs]
  P13[013 runtime modernization spike]
  MAIN --> P1 --> P2 --> P2a --> P2b --> P3
  P3 --> P4
  P3 --> P5
  P4 --> P6
  P5 --> P6
  P3 --> P7
  P7 --> P8
  P3 --> P8
  P8 --> P9
  P6 --> P10
  P7 --> P10
  P9 --> P11
  P10 --> P11
  P6 --> P12
  P7 --> P12
  P8 --> P12
  P9 --> P12
  P10 --> P12
  P11 --> P12
  P12 --> P13
```

### 9.4. Szczegół PR i kryteria akceptacji

#### PR 001 — `chore/baseline-ci-and-status`

- Zidentyfikuj i udokumentuj prawdziwe komendy `python`, `meteor test`, Docker build/start.
- Dodaj `docs/implementation-status.md` z tabelą PR i statusem `Not started`.
- Rozszerz testy bez zmian zachowania aplikacji; CI ma raportować błąd, nie ignorować.
- Ustal czy repo da się zbudować od czystego checkoutu; jeśli nie, zapisz blocker i nie udawaj sukcesu.
- Acceptance: testy istniejące i nowe są uruchomione; CI przechodzi albo jawnie raportuje niezależny blocker z reprodukcją.

#### PR 002 — `spike/usos-api-discovery`

- Zaimplementuj osobny, niewielki read-only probe; nie łącz go jeszcze z app database.
- Wyznacz `fac_id` Instytutu Matematycznego i, jeśli jest potrzebny, Instytutu Informatyki. Zachowaj pełną odpowiedź i potwierdzoną nazwę jednostki.
- Sprawdź endpoint `courses/search` bez OAuth, `course`, `course_edition` (wyłącznie pola publiczne), `terms_index`.
- Zbadaj kompletność listy i porównaj ją z wiarygodnym licznikiem. Udokumentuj limit 100 i to, czy alternatywna enumeracja jest faktycznie kompletna.
- Zapisz przykładowe odpowiedzi do małych fixtures (bez danych osobowych), mapowanie i listę pól niedostępnych.
- Acceptance: `docs/data-sources/usos-uwr.md` odpowiada jasno: „pełny katalog możliwy / częściowo możliwy / nieudowodniony”, ma liczby i reprodukowalne komendy.
- Stop condition: jeśli enumeracja jest niekompletna, nie implementuj pełnego automatycznego importu; przedstaw alternatywę i poproś o decyzję.

#### PR 002a — `spike/usosweb-html-discovery`

- Zbadaj wyłącznie publiczny, anonimowy katalog HTML USOSweb jako alternatywę na wypadek niedostępnego hosta API.
- Ogranicz online probe do maksymalnie trzech stron, stosuj timeout i przerwę między żądaniami; nie obchodź logowania, CAPTCHA ani ograniczeń dostępu.
- Raportuj licznik widoczny w HTML, paginację, liczbę odczytanych/unikalnych kodów i powtórzenia linków. Nie oznaczaj katalogu jako kompletnego, jeśli probe nie przejdzie wszystkich stron i nie uzgodni liczności.
- Dodaj testy offline parsera i limitów. Nie implementuj importu produkcyjnego ani nie zapisuj katalogu do aplikacji.
- Acceptance: wykazano, że publiczne strony i stabilne identyfikatory da się odczytać ograniczonym probe’em, a status kompletności pozostaje jawny.

#### PR 002b — `spike/usosweb-full-enumeration`

- Wykonaj sekwencyjną próbę przejścia publicznych stron HTML katalogu z limitem do 500 rekordów na stronę, co najwyżej 100 stron i co najmniej sekundową przerwą między GET-ami.
- Wymagaj HTTPS, blokuj przekierowania poza tym samym hostem i sprawdzaj monotoniczny offset oraz limit w URL-u następnej strony.
- Raportuj liczbę stron, statusy HTTP, liczbę unikalnych kodów, duplikaty, deklarowany licznik i skrót zbioru kodów. Nie archiwizuj pełnych opisów przedmiotów.
- Nawet po dojściu do końca widocznej paginacji pozostaw katalog `unknown`, dopóki licznik nie zostanie niezależnie zweryfikowany.
- Acceptance: pełna próba albo dokładnie udokumentowany blocker; nigdy nie wyciągaj kompletności z samego HTML.

#### PR 003 — `feat/catalog-domain-v2`

- Dodaj nowe typy i schematy; nie usuwaj jeszcze starych typów.
- Dodaj `uid` namespaced, CourseEdition, AcademicTerm, manifest importu.
- Dodaj testy kolizji ID i parsowania niekompletnych danych.
- Utrzymaj adaptery zgodności dla starych rekordów.
- Acceptance: równocześnie może istnieć `ii-enrolment:12` i `uwr-usos:12`; schemat nie zakłada ECTS obowiązkowego.

#### PR 004 — `feat/ii-catalog-adapter-v2`

- Zachowaj obecne Scrapy spiders; dodaj mapowanie istniejących `courses.json` i `offer.json` do `Course`/`CourseEdition`.
- Nie wyrzucaj pól `courseType`, `effects`, `tags`; przenieś je do lokalnej metadanej/klasyfikacji źródła, by stare rulesets działały.
- Testy fixtures dla obu plików i niepoprawnych wierszy.
- Acceptance: dane informatyczne w UI mają te same nazwy/ECTS/semestrowe źródła co przed zmianą.

#### PR 005 — `feat/usosweb-html-scraper`

- Zaimplementuj scraper publicznego katalogu HTML w `planer-uwr-scraping/usosweb/`, używając sprawdzonej paginacji z PR002b; nie dodawaj klienta API.
- Najpierw przygotuj fixtures i parser stron listy oraz szczegółów. Ograniczony smoke test online ma potwierdzić aktualne selektory szczegółów przed pełnym crawl’em.
- Crawl list i szczegółów ma być sekwencyjny lub mieć bardzo niską współbieżność, opóźnienie co najmniej 1 s, timeout, cache, retry/backoff i możliwość wznowienia.
- Generuj canonical snapshot + manifest z osobnymi licznikami list/detail, błędami i `complete|partial|unknown`. Nie oznaczaj snapshotu `complete`, jeśli brakuje choć jednej wymaganej strony lub szczegółu.
- Zachowaj source URL i proweniencję. Nie wyprowadzaj ECTS ani semestru z nazw/heurystyk; brak danych to `unknown`.
- Zaobserwowana lista Instytutu Matematycznego miała 261 pozycji; pełny pobór ich szczegółów to około 261 żądań plus paginacja listy i wymaga osobnego, jawnego uruchomienia. Nie uruchamiaj go automatycznie w testach/CI. PR005 smoke test ogranicza się do najwyżej dwóch szczegółów; normalne CLI domyślnie nie pobiera szczegółów, a `--max-details` ma twardy limit 261 do czasu ponownego potwierdzenia większej listy.
- Acceptance: parser ma testy offline na fixture’ach, smoke test potwierdza aktualny markup, a raport kompletności pokazuje co dokładnie zostało pobrane i co ewentualnie zawiodło.

#### PR 006 — `feat/catalog-import-pipeline`

- Waliduj snapshot przez schematy, upsert po `uid`, import transakcyjny lub mechanizm aktywnego snapshotu, bez kasowania poprzednich danych w razie błędu.
- Indeksy unikalne dla `uid`, provider+externalId, CourseEdition key.
- `server/main.ts` nie importuje tylko raz przy pustej bazie; rozdziel inicjalizację seedów od jawnego procesu importu.
- Nie uruchamiaj scraping w `Meteor.startup` dla każdego procesu serwera.
- Acceptance: powtórny import daje identyczny stan; zły/partial manifest nie nadpisuje complete snapshot; raw ECTS, rozpoznane opcje, etykiety, URL i proweniencja pozostają w CourseEdition bez wyboru opcji za użytkownika.

#### PR 007 — `feat/plan-schema-v2`

- Zmień `CourseEntry` na `courseUid` + opcjonalne `editionUid`/snapshot display fields.
- Dodaj migracje z zachowaniem starego klucza i backupu.
- Wspieraj `custom` z UUID, bez konfliktu z ID źródeł.
- Dodaj per-entry `ectsSelection` (wybrana opcja edycji albo ręczna wartość z proweniencją), z obsługą ułamkowych ECTS; nie zapisuj wyboru na globalnym kursie.
- Migracja v1 zachowuje wszystkie wpisy i nie zgaduje, do którego wariantu źródłowego należał dawny ECTS. Historyczne wpisy bez bezpiecznego mapowania pozostają bez wyboru (`unknown`); istniejące jawnie wpisane ECTS kursu własnego można zachować jako ręczny wybór wpisu.
- Export/import v2 z walidacją i obsługą duplikatów.
- Acceptance: fixture v1 z każdego obecnego `source` migruje do v2 bez utraty wpisów; brak niejednoznacznego wyboru zostaje unknown; round trip eksport/import zachowuje semestry, wpisy i ich wybory ECTS.

#### PR 008 — `feat/program-requirement-engine`

- Czysty moduł domenowy, bez `Meteor`, `Mongo`, `React`.
- Implementuje rodzaje wymagań z §6.2 i stany z §6.3.
- Adapter starych informatycznych `Rulesets` zachowuje dotychczasowe podsumowanie.
- Sumy ECTS czytają `ectsSelection` z każdego wpisu planu, nie wariant z katalogu; pominięty wybór nie jest 0 ani automatycznym zaliczeniem.
- Acceptance: testy na granicach progów, wariantach, braku danych, odpowiednikach, powtarzanych kursach i wielu kategoriach.

#### PR 009 — `feat/isim-program-v1`

- Odczytaj oficjalny program i komentarz do programu, znajdź wersję dla kohorty 2025 (albo zapisz nierozstrzygnięte).
- Przepisz wszystkie wymagania i wyjątki do `rules-v1.json`; każda reguła ma źródło: link, strona, tabela/sekcja.
- Wprowadź ekwiwalencje matematyczne/informatyczne i limity wariantów podstawowych zgodnie z dokumentem.
- Nie zgaduj mapowań nazw kursów USOS — trzymaj mapowania w oddzielnym pliku classification.
- `status=draft` do ręcznego przeglądu przez studenta/tutora.
- Acceptance: testy reguł z ręcznie obliczonymi scenariuszami; raport wszystkich reguł bez źródła = zero.

#### PR 010 — `feat/catalog-multisource-ui`

- Zmień UI na nowe modele, filtry i dynamiczne terminy.
- Usuń `limit: 20`; wprowadź paginację/„load more” i zachowaj drag-and-drop.
- Pokaż source, url, ECTS confidence, unknown data.
- Przy wpisie planu pokaż dokładny tekst i dostępne opcje ECTS źródła oraz pole wartości ręcznej; wybór zmienia wyłącznie ten wpis i nie sugeruje mapowania opcji na program.
- Acceptance: użytkownik może znaleźć kurs z obu providerów; semestry wynikają z katalogu, a nie stałej.

#### PR 011 — `feat/isim-requirements-ui`

- Podsumowanie pokazuje wszystkie stany z evaluator.
- Każde wymaganie wyjaśnia obliczenie i wymienia kursy zaliczane do progu.
- Wersja programu i rocznik widoczne; status draft wyraźnie oznaczony.
- Acceptance: brakujący ECTS daje unknown, nie false pass; `manual-review` nie jest automatycznie zaliczany.

#### PR 012 — `test/isim-e2e-and-docs`

- Dodaj pełen scenariusz testowy i dokumentację developer/user.
- README opisuje uruchomienie, aktualizację katalogu, import/export, ograniczenia i procedurę poprawy klasyfikacji.
- Dodaj report z testów, buildu, importu i znanych limitów.
- Acceptance: nowy checkout może uruchomić planera według instrukcji; użytkownik potrafi utworzyć plan ISIM, dodać kurs z matematyki, sprawdzić reguły, wyeksportować i zaimportować plan.

#### PR 013 — `chore/runtime-modernization-spike`

- Oddzielny audyt kompatybilności i propozycja upgrade'u Meteor 2.16/Node 14/Mongo 4.4.
- Nie wykonuj automatycznego upgrade'u „przy okazji”.
- Przygotuj osobny plan PR, szczególnie jeśli przejście Meteor 2 -> 3 wymaga zmian API async/server.
- Acceptance: dokument ADR z proponowanymi wersjami, ryzykami, testami, rollbackiem i osobną decyzją użytkownika.

---

## 10. Podział pracy agentów

### 10.1. Role

- **Orchestrator (główny Codex):** pilnuje ROADMAP, tworzy/aktualizuje branch plan, wybiera kolejny PR, integruje wyniki, nie pozwala agentom przeskakiwać zależności.
- **USOSweb source researcher:** read-only analiza publicznego HTML; potwierdza paginację listy, selektory szczegółów, pola, request count i ograniczenia kompletności. PR002 API pozostaje tylko kontekstem historycznym.
- **Program researcher:** tylko analiza read-only; porównuje oficjalny program i cohort 2025, tworzy rejestr wymagań, nie zmienia kodu silnika.
- **Catalog worker:** implementuje jeden branch związany z modelem/importem; nie zmienia wymagań ISIM ani UI poza kontraktem.
- **Rules worker:** implementuje wyłącznie silnik i testy domenowe; nie edytuje importerów.
- **UI worker:** implementuje wyłącznie interfejs na zatwierdzonych typach.
- **Reviewer:** read-only code review: correctness, security, migration, test omissions, source provenance.

### 10.2. Bezpieczna równoległość

- Maksymalnie 3–4 subagenty naraz, ale na początku uruchom równolegle wyłącznie role read-only (USOS, program, codebase/test audit).
- Nie dawaj dwóm agentom zapisu do wspólnego checkoutu.
- Implementacje na niezależnych branchach mogą być równoległe tylko w osobnych `git worktree`.
- Merge'y wykonuje główny agent dopiero po review i zielonych testach; bez auto-push i auto-merge.
- W razie konfliktu: nie rozwiązuj go przez usunięcie kodu drugiego agenta; odtwórz intencję obu branchy i zachowaj testy.

---

## 11. Definition of Done

MVP jest ukończone dopiero gdy wszystkie poniższe punkty są spełnione:

- [ ] Aplikacja buduje się od czystego checkoutu; dokładna komenda i log są zapisane.
- [ ] Istniejące programy informatyczne nadal tworzą i oceniają plany poprawnie.
- [ ] Scraper publicznej oferty Instytutu Matematycznego w USOSweb raportuje jawnie kompletność listy i stron szczegółów dla konkretnego snapshotu; częściowy crawl nie zastępuje ostatniego kompletnego katalogu.
- [ ] Scraper USOSweb korzysta wyłącznie z publicznych stron i nie pobiera prywatnych danych studenta.
- [ ] Import danych jest idempotentny i nie nadpisuje ostatniego dobrego katalogu partial snapshotem.
- [ ] ID providerów nie kolidują.
- [ ] ECTS i egzamin mają provenance/unknown semantics.
- [ ] Źródłowe warianty ECTS są zachowane bez automatycznego przypisania do programu; wybór ECTS jest per wpis planu, a brak wyboru pozostaje unknown.
- [ ] LocalStorage v1 migruje do v2 bez utraty danych; export/import round trip przechodzi testy.
- [ ] Program ISIM jest przypisany do poprawnej wersji i rocznika; każda reguła ma wskazane oficjalne źródło.
- [ ] Silnik poprawnie raportuje fulfilled/not-fulfilled/unknown/manual-review.
- [ ] UI pokazuje przedmioty matematyczne i informatyczne oraz dynamiczne semestry.
- [ ] E2E obejmuje cały podstawowy przepływ.
- [ ] README opisuje ograniczenia i fakt, że planer nie zastępuje decyzji tutora/dziekanatu.
- [ ] Wszystkie zmiany zmergowane dopiero po ludzkiej akceptacji PR.

---

## 12. Ryzyka i wymagane decyzje człowieka

| Ryzyko / decyzja | Dlaczego | Co ma zrobić agent |
|---|---|---|
| Aktualność i kompletność oferty IM w USOSweb | Na 2026-12-20 listing jednostki `2812` deklarował 261 pozycji; PR002b potwierdził osobno cały katalog | PR005 waliduje dynamiczną paginację i markup; raportuje oddzielnie listę/szczegóły, nie interpretuje deklarowanego licznika jako niezależnego dowodu |
| Aktualność programu ISIM | publicznie dostępny program jest oznaczony jako obowiązujący od 2022 r. | Ustalić wersję właściwą dla rocznika 2025 i zmiany w uchwałach; nie zatwierdzać samodzielnie |
| ECTS USOSweb | HTML może nie ujawniać ECTS albo może pokazywać wartość zależną od edycji | Zachować dokładnie zaobserwowaną wartość i URL; bez danych używać `unknown`, bez potwierdzenia nie traktować jej jako oficjalnej |
| Wybór wariantu ECTS | Ta sama edycja może podawać alternatywne wartości zależne od programu, a katalog nie dowodzi, która dotyczy studenta | Wpis planu przechowuje jawny wybór użytkownika (źródłowa opcja lub wartość ręczna); bez wyboru pozostaje `unknown`. Nie wnioskuj wariantu z programu ani klasyfikacji kursu. |
| Klasyfikacja kursów | sama jednostka/nazwa nie wystarcza do rozpoznania kategorii programu | Proponować mapowania, wymagać jawnego źródła i ręcznej akceptacji |
| Prawa do danych | dokumentacja USOS wspomina o copyright danych publicznych | Zminimalizować replikację opisów; sprawdzić warunki użycia przed publicznym wdrożeniem |
| Runtime | Node 14/Mongo 4.4/Meteor 2.16 są stare | osobny ADR i upgrade po testach, bez mieszania z funkcjami ISIM |
| Plany historyczne | obecna wersja v1 ma własny format i istniejące plany | migracja v1->v2, backup i raport o nierozpoznanych kursach |

---

## 13. Plan uruchamiania Codex

Szczegóły komend i inicjalizacji Git są w `REPO_SETUP.md`. Zasada pracy:

1. Najpierw załóż Git na wersji bez logowania i zrób commit baseline.
2. Skopiuj do repo `AGENTS.md`, `ROADMAP.md`, `.codex/config.toml` i `.codex/agents/` z tego pakietu.
3. Uruchom Codex w katalogu głównym. Wklej cały `CODEX_START_PROMPT.md`.
4. Pierwsza runda ma być read-only: codebase audit + USOS probe planning + program source audit. Po raporcie dopiero implementacja PR 001.
5. Każdy PR wykonuj osobno. Po merge zaktualizuj branch `main`, dopiero wtedy uruchom następną falę.
6. Traktuj `docs/implementation-status.md` jako dziennik stanu, ale aktualizuj go wyłącznie po realnym wykonaniu komend.

Nie uruchamiaj całego planu w jednej, niekontrolowanej operacji. To długi projekt, a poprawność danych programowych ma większe znaczenie niż szybkość wygenerowania kodu.
