# USOS UWr: discovery API i kompletność katalogu

## Wniosek na dzień audytu

**Kompletność katalogu: nieudowodniona (`unknown`).** Z tego środowiska nie udało się rozwiązać hosta `usosapps.uni.wroc.pl`, więc nie otrzymano odpowiedzi HTTP, identyfikatorów jednostek, liczników ani wyników kursów. Błąd DNS środowiska nie dowodzi, że API jest niedostępne dla użytkowników ani że API nie potrafi zwrócić pełnego zbioru.

Nie zapisujemy `fac_id` ani przykładowych kursów, bo nie uzyskaliśmy odpowiedzi z instalacji UWr. Nie należy uruchamiać importera katalogu na podstawie tego raportu.

## Źródła i kontrakt API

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

Instalację można wskazać przez `USOS_API_BASE_URL` lub `--base-url`; timeout można zmienić przez `--timeout`. Nie przekazuj tokenów ani danych prywatnych. Zachowaj JSON raportu wraz z komendą i datą, a przed udostępnieniem sprawdź, czy nie zawiera pól opisowych, których redystrybucja jest ograniczona.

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

## Co jest potrzebne, aby rozstrzygnąć kompletność

Uruchomić probe z hosta, który może rozwiązać i połączyć się z instalacją UWr, zachować odpowiedzi/statusy i porównać liczbę unikalnych `course_id` z wiarygodnym dokładnym licznikiem. Jeśli taki licznik lub pełna enumeracja nie są dostępne, wynik pozostaje `unknown` i trzeba uzgodnić kontrolowany CSV/JSON albo inne jawne źródło. Nie należy próbować obchodzić logowania, CAPTCHA ani ograniczeń API.
