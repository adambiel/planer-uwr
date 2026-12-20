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
5. Nie zakładaj, że `courses/search` zwraca cały katalog. Dokumentacja USOS ogranicza jedno zapytanie do 100 wyników. Import musi raportować kompletność i nie może po cichu pomijać wyników.
6. Nie zapisuj sekretów, tokenów, haseł ani danych osobowych do repozytorium. Publiczne endpointy USOS odpytywać wyłącznie metodami GET, z ograniczoną równoległością i cache.
7. Nie usuwaj działającej obsługi informatyki. Planer ma obsługiwać co najmniej istniejące programy informatyczne oraz nowy ISIM.
8. Nie dopisuj `courseType`/`effects` USOS-owym przedmiotom na siłę. Klasyfikacja programu jest warstwą lokalną, niezależną od surowych danych źródłowych.
9. Nie traktuj braku ECTS, informacji o egzaminie lub semestrze jako zera albo wartości domyślnej. Używaj `unknown`/`null` i wyjaśniaj, czego brakuje.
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
2. Katalog łączy co najmniej istniejące źródło Instytutu Informatyki i publiczne dane USOS UWr.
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

## 3. Zweryfikowane fakty USOS i strategia pozyskiwania katalogu

### 3.1. Instalacja UWr

Używaj instalacji UWr:

```text
https://usosapps.uni.wroc.pl
```

Lista oficjalnych instalacji USOS wskazuje Uniwersytet Wrocławski pod tym adresem; wpis podaje wersję instalacji 7.0.4.0-2a z datą 2024-07-03. Dokumentacja główna (`apps.usos.edu.pl`) jest serwerem dokumentacyjnym/mother server, a nie adresem do odpytywania produkcyjnych danych uczelni. W kodzie trzymaj base URL w konfiguracji i nie koduj go w wielu miejscach.

### 3.2. Metody przydatne do prototypu

Ścieżki metod (do wywoływania względem base URL UWr):

- `GET /services/fac/search` — znajdź jednostki po nazwie/kodzie. `lang` i `query` są wymagane. Wartości `num`/`start` obsługują paginację; max 20 wyników na stronę i 100 na zapytanie.
- `GET /services/fac/faculty` — szczegóły konkretnej jednostki po `fac_id`.
- `GET /services/fac/subfaculties_deep` — lista identyfikatorów wszystkich jednostek potomnych dla `fac_id`.
- `GET /services/courses/search` — anonimowe wyszukiwanie przedmiotów. Parametry obejmują `lang`, opcjonalne `name`, `fac_id`, `fac_deep`, `fields`, `num` (max 20), `start`; API zwraca `next_page`, ale nie zwróci więcej niż 100 wyników dla jednego zapytania.
- `GET /services/courses/course` — anonimowe szczegóły kursu. `course_id` może być listą ID rozdzieloną `|`; `fields` wybiera pola.
- `GET /services/courses/courses` — szczegóły wielu znanych kursów; nie służy do odkrywania nieznanych ID.
- `GET /services/courses/course_edition` — dane konkretnej edycji kursu w semestrze; dokumentacja oznacza Consumer/Token jako opcjonalne, ale pola użytkownika/grup mogą wymagać tokenu. Prototyp ma sprawdzić, które neutralne pola są dostępne anonimowo.
- `GET /services/terms/terms_index` — lista terminów akademickich; obsługuje `term_type=semester` i `active_only`. Dokumentacja wymaga SSL, więc używaj HTTPS.
- `GET /services/terms/term` — szczegóły terminu, m.in. nazwa, daty i status aktywności.

Wyszukiwanie kursów i szczegóły `courses/course` w dokumentacji mają `Consumer: ignored`, `Token: ignored`, a więc nie wymagają OAuth ani klucza. `course_edition` ma Consumer/Token opcjonalne. Nie implementuj metod wymagających tokenu.

### 3.3. Krytyczne ograniczenie kompletności

`courses/search` zwraca maksymalnie 20 wyników na stronę i maksymalnie 100 wyników dla pojedynczego zapytania. `next_page=true` nie gwarantuje, że można pobrać cały duży katalog przez kolejne offsety. Dlatego:

1. Pierwszą implementacją ma być diagnostyczny spike, a nie importer produkcyjny.
2. Spike musi znaleźć jednostkę Instytutu Matematycznego i Instytutu Informatyki, pobrać ich statystyki/jednostki podrzędne, wykonać kilka zapytań i zapisać raport.
3. Raport ma podać liczbę znalezionych pozycji, liczbę unikalnych `course_id`, informacje `next_page`, powtórzenia, odpowiedzi HTTP i sposób uzyskania listy.
4. Agent ma sprawdzić, czy wyszukiwanie bez `name`, `fac_id` + `fac_deep`, rozbicie zapytań lub listy jednostek pozwalają zbudować listę kursów kompletną względem wiarygodnego licznika. Nie zakładaj, że rozbicie po literach działa, dopóki nie zostanie udowodnione testem.
5. Jeśli API nie umożliwi pełnego katalogu: przedstaw udokumentowaną alternatywę — publiczny katalog USOSweb/HTML, jeśli jest dostępny bez logowania i pozwala pozyskać identyfikatory, albo kontrolowany import CSV/JSON. Nie obchodź logowania, CAPTCHA ani kontroli dostępu.
6. Importer ma mieć status kompletności (`complete`, `partial`, `unknown`) i nigdy nie zastępować kompletnego katalogu częściowym zbiorem.

### 3.4. Zachowanie importera

- Ogranicz równoległość do 1–2 requestów; dodaj timeout, retry z backoffem, cache, User-Agent identyfikujący projekt i logi.
- Nie wysyłaj requestów przy każdym uruchomieniu frontendu. Import to oddzielna komenda/etap wdrożenia.
- Przechowuj snapshot raw JSON oraz manifest importu (źródło, data, liczby rekordów, ostrzeżenia, hash plików).
- Import do MongoDB idempotentny: upsert po `uid`; nie czyść całej kolekcji przy błędzie.
- Nowy snapshot publikuje się atomowo po walidacji. Jeżeli pobranie jest niekompletne albo schema validation failuje, pozostaw poprzedni aktywny katalog.
- ECTS w `courses/course` to `ects_credits_simplified` — dokumentacja ostrzega, że wartość może się różnić dla programu, semestru i wariantu. Nie traktuj jej jako wiążącej. ECTS może być `unknown`, `source-estimate` lub ręcznie zweryfikowane.
- USOS wymienia prawa autorskie do danych nawet jeśli są publiczne. Zachowuj URL źródłowy, minimalizuj kopiowanie długich opisów, dodaj atrybucję i zweryfikuj warunki użycia przed publicznym udostępnieniem pełnych danych.

---

## 4. Architektura docelowa

### 4.1. Ogólny przepływ

```mermaid
flowchart TD
  subgraph Sources[Źródła]
    II[Scrapy: oferta Instytutu Informatyki]
    USOS[USOS API UWr]
    Manual[Kontrolowane poprawki / ręczny import]
  end

  subgraph Ingestion[Ingestion offline]
    IIAdapter[II adapter + walidacja]
    USOSAdapter[USOS API client + adapter]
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

- `USOS_API_BASE_URL=https://usosapps.uni.wroc.pl` jako konfiguracja ingestion; nie udostępniaj jej do edycji użytkownikowi końcowemu.
- `USOS_FACULTY_CONFIG`/plik YAML/JSON z nazwami i ID jednostek potwierdzonymi przez spike. Nie hardcoduj `fac_id` przed uzyskaniem rzeczywistej wartości.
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
  ects?: {
    value: number;
    provenance: 'ii-offer' | 'usos-simplified' | 'manual-verified';
    confidence: 'verified' | 'estimated';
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

Jeżeli USOS nie podaje ECTS dla edycji, zachowaj wartość uproszczoną jako estymację albo `unknown`; nie przepisuj jej jako oficjalnej.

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
- Suma ECTS per semestr i ogółem liczy tylko wartości znane; obok pokaż liczbę kursów z nieznanym ECTS.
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

### 8.2. Testy importera USOS

- Fixture tests: parser JSON prawidłowych odpowiedzi i brakujących pól.
- Test paginacji: `start`, `next_page`, max 20, limit 100.
- Test duplikatów po kursach z wielu jednostek.
- Test braku wyników/HTTP 4xx/5xx/timeout/rate limiting.
- Test kompletności: import status `partial` nie może zastąpić aktywnego katalogu `complete`.
- Contract testy zapytań anonymnych; nie wymagaj API key.
- Oddziel testy online (opcjonalne, ręczne/nightly) od deterministycznych testów offline.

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
| 005 | `feat/usos-api-importer` | Dodać importer USOS zgodny z potwierdzonym discovery; idempotentny eksport canonical JSON | `planer-uwr-scraping/usos/` | PR 002 + PR 002a + PR 003 |
| 006 | `feat/catalog-import-pipeline` | Walidacja manifestu i atomowy upsert do MongoDB; indeksy provider/uid; zachowanie ostatniego kompletnego katalogu | `server/imports/`, `imports/api/`, testy integracyjne | PR 004 + PR 005 |
| 007 | `feat/plan-schema-v2` | Zmienić referencje planu na `courseUid`; migracja localStorage v1; export/import v2 | `imports/domain/plans/`, `imports/api/plans.ts`, landing page | PR 003 |
| 008 | `feat/program-requirement-engine` | Czysty evaluator deklaratywnych reguł i adapter starych informatycznych rulesets | `imports/domain/programs/`, testy domenowe | PR 003 + PR 007 |
| 009 | `feat/isim-program-v1` | Wprowadzić draft reguł ISIM z pełnym rejestrem źródeł i testami; status `draft` do akceptacji | `docs/programs/isim/`, `imports/domain/programs/` | PR 008 + ręczna weryfikacja dokumentu |
| 010 | `feat/catalog-multisource-ui` | Multi-source search, dynamiczne semestry, brak arbitralnego limitu 20, oznaczenia pochodzenia | `imports/ui/pages/PlanPage/Listing/`, `CourseWrapper`, CSS | PR 006 + PR 007 |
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
  P5[005 USOS importer]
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

#### PR 005 — `feat/usos-api-importer`

- Zaimplementuj client z base URL config, timeout, retry/backoff, cache, rate limit i testami offline.
- Implementuj wyłącznie ścieżkę potwierdzoną w PR 002.
- Generuj canonical snapshot + manifest z `complete|partial|unknown`, liczbami i błędami.
- Zachowaj informacje `ects_credits_simplified` jako estymację, nie oficjalne ECTS.
- Acceptance: importer odtwarza fixtures deterministycznie i nie wymaga OAuth.

#### PR 006 — `feat/catalog-import-pipeline`

- Waliduj snapshot przez schematy, upsert po `uid`, import transakcyjny lub mechanizm aktywnego snapshotu, bez kasowania poprzednich danych w razie błędu.
- Indeksy unikalne dla `uid`, provider+externalId, CourseEdition key.
- `server/main.ts` nie importuje tylko raz przy pustej bazie; rozdziel inicjalizację seedów od jawnego procesu importu.
- Nie uruchamiaj scraping w `Meteor.startup` dla każdego procesu serwera.
- Acceptance: powtórny import daje identyczny stan; zły/partial manifest nie nadpisuje complete snapshot.

#### PR 007 — `feat/plan-schema-v2`

- Zmień `CourseEntry` na `courseUid` + opcjonalne `editionUid`/snapshot display fields.
- Dodaj migracje z zachowaniem starego klucza i backupu.
- Wspieraj `custom` z UUID, bez konfliktu z ID źródeł.
- Export/import v2 z walidacją i obsługą duplikatów.
- Acceptance: fixture v1 z każdego obecnego `source` migruje do v2, a round trip eksport/import zachowuje semestry i wszystkie wpisy.

#### PR 008 — `feat/program-requirement-engine`

- Czysty moduł domenowy, bez `Meteor`, `Mongo`, `React`.
- Implementuje rodzaje wymagań z §6.2 i stany z §6.3.
- Adapter starych informatycznych `Rulesets` zachowuje dotychczasowe podsumowanie.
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
- **USOS researcher:** tylko analiza read-only w PR 002; potwierdza endpoints, coverage, pola, przykładowe odpowiedzi.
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
- [ ] USOS importer ma udowodnioną, jawnie opisaną kompletność (albo wybrany jawny fallback); nie ma nieudokumentowanego obcięcia do 100 wyników.
- [ ] Import z USOS jest anonimowy i nie pobiera prywatnych danych studenta.
- [ ] Import danych jest idempotentny i nie nadpisuje ostatniego dobrego katalogu partial snapshotem.
- [ ] ID providerów nie kolidują.
- [ ] ECTS i egzamin mają provenance/unknown semantics.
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
| Kompletność katalogu USOS | `courses/search` ma limit 100 wyników na zapytanie | Udowodnić kompletność albo zaproponować alternatywę; zatrzymać PR 005 przy braku dowodu |
| Aktualność programu ISIM | publicznie dostępny program jest oznaczony jako obowiązujący od 2022 r. | Ustalić wersję właściwą dla rocznika 2025 i zmiany w uchwałach; nie zatwierdzać samodzielnie |
| ECTS USOS | `ects_credits_simplified` może się różnić dla programu/edycji | Oznaczyć jako estymację lub unknown; nie używać jako oficjalnej wartości bez weryfikacji |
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
