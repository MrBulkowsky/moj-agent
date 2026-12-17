# Wynik JSON Studio Nova

Ten dokument opisuje etap JSON zachowany w historii projektu.
Na aktualne polecenie użytkownika aktywna trasa używa Output.text i instrukcji
Studio Nova z krótką propozycją dla klienta oraz informacją dla pracownika.
Nie przesyła przykładów few-shot JSON. Schemat i jego testy pozostają w kodzie.

Serwer korzysta z AI SDK 7, streamText i Output.object ze schematem Zod.
OpenRouter otrzymuje response_format json_schema. Wybrany model musi obsługiwać
wyniki strukturalne. Nie przełączamy automatycznie modelu ani nie ponawiamy
płatnych wywołań.

## Pola

| Pole | Dozwolone wartości |
| --- | --- |
| category | sales, support, billing, unknown |
| priority | normal, high |
| draft | Niepusty tekst szkicu |
| needs_review | Boolean true lub false |

Wszystkie pola są wymagane. Inne pola są odrzucane.
Schemat odpowiada materiałom lekcji i dodatkowo odrzuca pusty szkic.
Nie zamieniamy napisu "false" na boolean.

Priorytet high oznacza pilny problem, np. link do spotkania za 30 minut.
Pozostałe wiadomości mają normal. needs_review ma być true przy brakujących
informacjach i działaniach wymagających pracownika. To instrukcje dla modelu.
Walidacja schematu sprawdza strukturę i typy, nie potwierdza prawdziwości treści.

Przykładowy wynik, przygotowany ręcznie

```json
{
  "category": "sales",
  "priority": "normal",
  "draft": "Dzień dobry, konsultacja online trwa 45 minut i kosztuje 150 zł brutto.",
  "needs_review": false
}
```

## Streaming i błędy

/api/chat przesyła ramki NDJSON. delta zawiera fragment podglądu, result
zawiera pełny zwalidowany obiekt, a error zawiera bezpieczny kod i komunikat.
Przeglądarka oznacza podgląd jako sprawdzany. Do historii trafia wyłącznie
obiekt result po poprawnym zakończeniu odbioru.

Odmowę rozpoznajemy po finishReason content-filter lub polu refusal w surowym
sygnale dostawcy. Surowe sygnały służą wyłącznie kontroli serwera i nie są
przesyłane do przeglądarki ani logowane. Gdy dostawca zwróci zwykły tekst odmowy
bez sygnału refusal, niezgodność JSON zostanie pokazana jako błąd formatu.

| Kod | Znaczenie |
| --- | --- |
| REFUSED | Model odmówił odpowiedzi |
| TRUNCATED | Limit wygenerowanych tokenów, nawet gdy fragment wygląda jak kompletny JSON |
| INVALID_FORMAT | Błąd parsowania lub walidacji schematu |
| STREAM_INTERRUPTED | Zerwane połączenie, anulowanie, timeout lub brak zakończenia |
| PROVIDER_ERROR | Błąd OpenRouter lub nieobsługiwany tryb modelu |

HTTP 401 nadal blokuje czat bez sesji. Błędy w trakcie transmisji są ramkami
error, bo po rozpoczęciu odpowiedzi nie można zmienić statusu HTTP.
Przy błędzie podgląd jest usuwany, a wpisana wiadomość wraca do pola.

## Sprawdzenia bez płatnych zapytań

Uruchom node scripts/test-json.mjs w Node.js obsługującym import plików TypeScript
(lokalnie Node.js 26). Test używa prawdziwego AI SDK i adaptera OpenRouter
z zastąpioną funkcją fetch. Nie wysyła żądań do OpenRouter.

Obejmuje prawidłowy wynik, cztery błędy z materiałów lekcji, niepoprawny JSON,
pusty szkic, ucięcie, odmowę, przerwanie oraz podział ramek i znaków UTF-8.
Weryfikuje także wysłanie response_format json_schema.

## Test ręczny

Odśwież czat i wyślij wiadomość M02 z materiałów lekcji.
Oczekiwany wynik zawiera support, high, niepusty draft oraz needs_review true.
Szkic ma skierować problem z linkiem do pracownika, bez potwierdzania wpłaty.

Pierwsze wywołanie prawdziwego modelu wykonuje użytkownik.
