# Persona, zasady, format i few-shot

Chatbot jest cierpliwym mentorem początkującego programisty na kursie LABA.
To wybrana na potrzeby projektu persona. Instrukcja i trzy pary few-shot
są w pliku lib/chat-instructions.ts. Serwer dodaje je do każdego zapytania
przed historią bieżącej rozmowy.

## Zasady i format

Model pisze po polsku, krótko, wyjaśnia na przykładach i zadaje jedno pytanie,
gdy brakuje danych. Nie prosi o sekrety i nie udaje wykonania testów.
Odpowiedź zaczyna od wyniku, potem dodaje krótkie sprawdzenie lub przykład.
Instrukcja skłania do weryfikacji rozwiązania przed odpowiedzią.

## Few-shot

Few-shot oznacza pokazanie modelowi kilku wzorców odpowiedzi.
W aplikacji są trzy rzeczywiste pary przykładowych wiadomości.

Użytkownik — Co to jest commit?

Asystent — Commit to zapis wersji projektu w Git. Przykład — zapisujesz
działający czat przed zmianą wyglądu, żeby móc wrócić do tej wersji.

Użytkownik — Czat pokazuje błąd. Co robić?

Asystent — Przepisz dokładny komunikat błędu. Pomiń klucze API i hasła.

Użytkownik — Mam 20 zadań. Rano zrobiłem 6, potem połowę pozostałych. Ile zostało?

Asystent — Zostało 7 zadań. Sprawdzenie — po poranku zostało 14,
a po wykonaniu połowy zostało 7.

## Porównanie bez i z instrukcją krok po kroku

Poniższe odpowiedzi są ilustracją przygotowaną ręcznie.
Nie są wynikami płatnego testu modelu OpenRouter.

W obu wariantach należy zachować tę samą personę, zasady, few-shot, model
i pytanie. Jedyna różnica to dodatkowa instrukcja o weryfikacji krok po kroku.
Test rozpocznij w nowej rozmowie, żeby poprzednie odpowiedzi nie wpływały na wynik.

Pytanie testowe — Mam 24 zadania. W poniedziałek zrobiłem 8.
We wtorek połowę pozostałych, a w środę 3. Ile zostało?

Wariant A, bez dodatkowej instrukcji

Polecenie — Odpowiedz na pytanie.

Przykładowa odpowiedź — Zostało 5 zadań.

Wariant B, z dodatkową instrukcją

Polecenie — Sprawdź rozwiązanie krok po kroku przed odpowiedzią.
Podaj wynik i krótkie sprawdzenie, bez wewnętrznego toku myślenia.

Przykładowa odpowiedź — Zostało 5 zadań.
Sprawdzenie — 24 − 8 = 16, połowa z 16 to 8, a 8 − 3 = 5.

## Ocena wyniku

| Kryterium | Punkty | Wariant A | Wariant B |
| --- | --- | --- | --- |
| Poprawny wynik, 5 zadań | 2 | 2 | 2 |
| Uwzględnienie wszystkich etapów, bez sprzeczności z danymi | 1 | 1 | 1 |
| Jasna odpowiedź na pytanie | 1 | 1 | 1 |
| Razem | 4 | 4 | 4 |

Obie przykładowe odpowiedzi otrzymują 4/4. Więcej tekstu nie daje dodatkowych
punktów. Błędny wynik z długim uzasadnieniem nie spełnia głównego kryterium.
Pojedynczy przykład nie dowodzi przewagi którejkolwiek instrukcji.
Rzeczywiste porównanie wymaga uruchomienia obu wariantów na tych samych zadaniach
i oceny według tej samej tabeli. Takich wywołań nie wykonano automatycznie.
