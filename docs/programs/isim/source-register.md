# ISIM UWr, rocznik 2025, projekt do akceptacji

Podstawą jest potwierdzenie użytkownika dotyczące rocznika 2025 oraz [strona WMI](https://wmi.uwr.edu.pl/isim-studenci/). Numery stron liczone od pierwszej strony PDF. Podane skróty SHA-256 dotyczą plików przekazanych w `programs_docs`. Daty w metadanych oznaczają początek obowiązywania programu, aktualizację komentarza lub miesiąc publikacji (pierwszy dzień miesiąca dla informatora).

- [program](https://wmi.uwr.edu.pl/wp-content/uploads/sites/288/2024/04/program_isim_2022.pdf) od 1.10.2022, `f1de54052b72c2ad57f040a3c01cc68c2fb60efa61fa005b12668565f48d496b`.
- [komentarz](https://wmi.uwr.edu.pl/wp-content/uploads/sites/288/2026/09/ISIM-komentarz-2026.pdf) z 30.09.2026, `0f94e3ac48cc49695179dfaefad6ac0c85b9354d55d132b124860595367560a2`.
- [informator](https://wmi.uwr.edu.pl/wp-content/uploads/sites/288/2026/09/ISIM-informator2026-1.pdf) dla I roku 2026, `c282268bcfc4ffab4d9631058c215c94f792a40fd15355874235be367d6b0fbb`. Przeniesienie wskazówek na rocznik 2025 wymaga zatwierdzenia.

## Decyzja użytkownika

W PR009 użytkownik wskazał, że od 2025 wycofano Rachunek prawdopodobieństwa dla informatyków, obowiązuje Rachunek prawdopodobieństwa 1 R na IM i trzeba wcześniej zaliczyć Miarę i całkę na IM. W planie wymagamy wcześniejszego semestru. Potwierdzenie zaliczenia wymaga osobnej oceny.

Program (s. 1, tab. 2, poz. 6) podaje semestr 5 i dopuszcza 1 R jako odpowiednik. Komentarz (s. 1, pkt 2a) i informator (s. 3) podają wycofanie od października 2026 i semestr 4 dla 1 R. Zalecają Miarę i całkę lub Analizę i topologię R, dopuszczając uzgodnioną z prowadzącym samodzielną naukę. W projekcie przyjęto termin 4 z komentarza i ostrzejszy warunek użytkownika. Przed zatwierdzeniem trzeba rozstrzygnąć datę, termin i wyjątki z tutorem.

## Rejestr reguł

| Identyfikatory | Podstawa |
|---|---|
| logika, metody, numeryczna, dyskretna, algorytmy, jezyki, limit-l | program s. 1 §2a tab. 1 z przypisem, s. 3 §3d. Informator s. 1 dopuszcza obie Logiki. |
| analiza-1, analiza-2, algebra-1, algebra-2, rownania, limit-basic | program s. 1 §2a tab. 2 poz. 1–5, s. 2 tab. 3, s. 3 §3d |
| prawdopodobienstwo, miara-przed, miara-zaliczenie | decyzja użytkownika powyżej, komentarz s. 1 pkt 2a, program s. 1 tab. 2 poz. 6 |
| algebra-wstep, algebra-kolejnosc, dyskretna-przed-l, dyskretna-przed-m | informator s. 2, komentarz s. 3 „Algebra” |
| wybor, wybor-ii, wybor-im, kierunkowe | program s. 2 §2b tab. 4–5, komentarz s. 1–2 pkt 2b |
| dodatkowe-ii, dodatkowe-im, wyjatki, seminarium, projekt, tutor | program s. 2 §2b, komentarz s. 1–2 „Tutorzy”, „Przedmioty do wyboru”, „Seminarium i projekt zespołowy” |
| jezyk, hs, wlasnosc | program s. 3 §2c |
| semestr-1 … semestr-6 | program s. 3 §3a–c |
| dyplom, egzamin, praca, ogolne, suma, bezposrednie, godziny | program s. 1 §2, s. 3 §3c, §4–5 i wskaźniki ECTS |
| wf, wypisy | komentarz s. 2 „Wychowanie fizyczne” i „Wypisy dyrektorskie” |
| magisterskie | informator s. 3 „Przedmioty obowiązkowe” |
| uznanie | program s. 2 §2b, s. 3 §3–4, komentarz s. 3 „Studiowanie ISIM+INF lub ISIM+MAT” |

## Mapowania i ograniczenia

Nazwy i identyfikatory sprawdzono w [ofercie II](https://zapisy.ii.uni.wroc.pl/offer/) (pole `courses-data`) i katalogu testowym IM z PR005, jednostka 2812. Szczegóły importu w [dokumentacji USOS](../../data-sources/usos-uwr.md). W tab. 5 obie pozycje Topologii (`tTop` i `tTopNew`) wymagają potwierdzenia równoważności. Przyjęto identyfikator z edycji 2025/26, drugi ma edycję 2026/27. Nie wolno policzyć obu jako dwóch różnych wyborów. Kurs WEPPO 242 jest poza tab. 4. Przedmioty IM rejestrowane przez II i inne wersje językowe wymagają potwierdzenia mapowania. Dodatkowa pula egzaminacyjna wymaga wskazania, które kursy pozostają po rozliczeniu sześciu wyborów. Miara i całka może być jednym z wyborów z tab. 5.

Program w tabeli 1 wymienia Analizę numeryczną bez wariantu. [Oferta dydaktyczna II](https://ii.uni.wroc.pl/media/uploads/2023/03/18/oferta_dydaktyczna_dla_studiow_informatycznych_na_uniwersytecie_wroclawskim.pdf) s. 2 §2 zalicza M jako L dla O2. W projekcie przyjęto oba identyfikatory (46 i 47). Limit L obejmuje tylko dwa przedmioty z wariantami wymienionymi w tabeli 1. Tutor powinien potwierdzić, czy obejmuje też Analizę numeryczną.

Suma planu w ostatnim semestrze jest informacyjna. Wymagany moduł dyplomowy sprawdza ręcznie 200 ECTS przed dodaniem 10 ECTS za dyplom. Pula 182 ECTS wymaga ręcznego zaliczenia także kursów WMI spoza mapowania.

### Identyfikatory semestralne II

W odczycie z 27.12.2026 zestawiono wpisy [oferty II](https://zapisy.ii.uni.wroc.pl/offer/) z [listami semestralnymi](https://zapisy.ii.uni.wroc.pl/courses/). W każdej grupie zgadzały się nazwa, opis, godziny, ECTS, egzamin, opiekun, typ, efekty i tagi. Reguła `logika` rozpoznaje Logikę dla informatyków (oferta 254, semestry 3900, 4141, 4522) i Logikę zaawansowaną (oferta 257, semestry 3906, 4134, 4475). Tylko druga grupa spełnia warunek wstępny Algebry I spośród tych dwóch kursów. Reguła `metody` rozpoznaje Metody programowania (oferta 281, semestry 3784, 4394).

[Reguły](rules-v1.json) · [Klasyfikacja](classification.json)
