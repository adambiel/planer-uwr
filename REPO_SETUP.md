# Przygotowanie repozytorium pod Codex

## Wariant A — pracujesz z ZIP-em bez logowania

Dostarczony ZIP `planer-uwr-bez-logowania.zip` nie zawiera `.git`. Rozpakuj go, wejdź do katalogu `planer-uwr-main` i zainicjuj repozytorium:

```bash
cd /ścieżka/do/planer-uwr-main
git init -b main
git add .
git commit -m "chore: establish no-login baseline"
```

Następnie skopiuj pliki z tego pakietu do głównego katalogu repozytorium:

```text
AGENTS.md
ROADMAP.md
CODEX_START_PROMPT.md
REPO_SETUP.md
.codex/
```

Zacommituj harness jako osobny commit:

```bash
git add AGENTS.md ROADMAP.md CODEX_START_PROMPT.md REPO_SETUP.md .codex
git commit -m "docs: add Codex execution plan for ISIM"
```

Jeżeli chcesz mieć zdalne repozytorium GitHub, utwórz nowe repo lub podłącz remote po sprawdzeniu, że nie nadpiszesz istniejącej historii.

## Wariant B — chcesz zachować historię oryginalnego GitHuba

Sklonuj oryginalne repozytorium i zastosuj patch bez logowania, który był dostarczony wcześniej. Zweryfikuj, że patch pasuje do aktualnego upstream:

```bash
git clone https://github.com/kamack38/planer-uwr.git
cd planer-uwr
git switch -c baseline/no-login
git apply --check /ścieżka/do/planer-uwr-no-login.patch
git apply /ścieżka/do/planer-uwr-no-login.patch
git diff --check
git add .
git commit -m "feat: remove login and store plans locally"
```

Następnie utwórz/ustal bazowy branch `main` zgodnie z polityką repozytorium i dołącz pliki Codex. Nie zakładaj, że upstream `main` zawiera zmiany z ZIP-a.

## Instalacja Codex CLI (Ubuntu)

Zainstaluj Codex CLI zgodnie z aktualną oficjalną instrukcją, następnie uruchom go w repozytorium i zaloguj się kontem ChatGPT:

```bash
cd /ścieżka/do/repozytorium
codex
```

Codex CLI działa lokalnie na plikach repozytorium. W interaktywnej sesji możesz używać `/plan` do planowania oraz `/subagents` do podglądu uruchomionych agentów. Sprawdź `codex --help`, jeśli Twoja wersja ma inne skróty/komendy.

## Izolacja równoległych branchy przez Git worktree

Zanim agent rozpocznie edycję, utwórz osobny worktree dla danego branchu. Przykład:

```bash
# z głównego checkoutu, gdy main jest czysty i aktualny
git switch main
mkdir -p ../planer-worktrees
git worktree add ../planer-worktrees/catalog-import-pipeline \
  -b feat/catalog-import-pipeline main

cd ../planer-worktrees/catalog-import-pipeline
codex
```

W tym Codex uruchom prompt tylko dla `feat/catalog-import-pipeline` i wskaż odpowiedni PR z ROADMAP. Drugi agent dostaje inny worktree i branch. Nie uruchamiaj dwóch writerów w jednym folderze.

Po skończonym zadaniu wróć do głównego checkoutu i sprawdź:

```bash
git worktree list
git branch --all
git status --short
```

Po review i wyraźnej zgodzie użytkownika możesz lokalnie scalić branch (preferuj squash merge przez PR w GitHubie). Nie usuwaj worktree przed sprawdzeniem diffu i testów.

## Zalecany sposób pracy

- Pierwsze uruchomienie: główny Codex tylko do audytu i planowania, bez edycji.
- Potem PR 001 i merge dopiero po review.
- Kolejne PR-y zgodnie z grafem w `ROADMAP.md`.
- Równoległe subagenty wykorzystuj najpierw do analizy USOS, programu i testów. Implementacje równolegle wyłącznie w osobnych worktrees.
- Każdy PR sprawdź sam przed merge. Agent nie może sam zatwierdzać własnego PR i pushować go do GitHuba bez Twojej zgody.

## Konfiguracja środowiska aplikacji

Do uruchomienia lokalnego aplikacji nadal potrzebujesz konfiguracji opisanej w aktualnym README i `.env.example`. Agent ma zweryfikować wymagane zmienne i nie może umieszczać prawdziwych haseł w commitach. Python scraper wymaga wersji Python zgodnej z `pyproject.toml` (obecnie `~=3.10.0`) i zależności Scrapy.
