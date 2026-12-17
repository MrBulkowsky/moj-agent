# Sprawdzenie walidacji Studio Nova

Test korzysta z istniejącego skryptu Node.js i node:assert/strict.
Nie zainstalowano nowego narzędzia.

Uruchom w katalogu projektu przy użyciu lokalnego Node.js 26

```powershell
npm.cmd run test:analysis
```

Wspólna funkcja validateAnalysis z lib/chat-output.ts jest używana przez
końcową walidację w createChatStream oraz bezpośrednio przez testy.
Endpoint /api/analyze przekazuje ten sam chatOutputSchema do Output.object.
Testy nie zawierają kopii definicji schematu.

## Pięć przypadków

Poprawny obiekt

```json
{
  "category": "sales",
  "priority": "normal",
  "draft": "Dzień dobry, konsultacja online trwa 45 minut i kosztuje 150 zł brutto.",
  "needs_review": false
}
```

| Przypadek | Wynik | Powód |
| --- | --- | --- |
| Poprawny obiekt | Zaakceptowany | Zgodne pola i typy |
| Brak draft | Odrzucony | Wymagany string, otrzymano undefined |
| needs_review jako tekst "false" | Odrzucony | Wymagany boolean, otrzymano string |
| category marketing | Odrzucony | Wartość spoza enum |
| Dodatkowe send_now true | Odrzucony | strict odrzuca nieznane klucze |

Test sprawdza kod unrecognized_keys oraz wskazanie send_now.
Sprawdza także, że oryginalny obiekt nadal zawiera send_now true.
Nie dochodzi do cichego usunięcia pola ani konwersji typów.

## Kontrolowane odpowiedzi zamiast prawdziwego modelu

Prawdziwy AI SDK i adapter OpenRouter otrzymują zastępczą funkcję fetch.
Zwraca ona lokalne fragmenty SSE. Model nie jest wywoływany.
Test tworzy odpowiedź przez createAnalysisResponse, tę samą funkcję,
której używa endpoint analizy, i odczytuje strumień przez readChatEvents,
używane także przez aplikację.

Kontrola sesji i publicznego katalogu modeli nie jest uruchamiana przez tę atrapę.
Test symuluje etap po autoryzacji i sprawdzeniu konfiguracji.
Nie wystawia serwera HTTP. Sprawdza status rzeczywistego obiektu Response
tworzonego przez wspólny kod endpointu.

| Symulacja | Powód zakończenia | Status HTTP | Kod błędu w strumieniu |
| --- | --- | --- | --- |
| Zwykły tekst „Nie mogę przygotować tej odpowiedzi.” | stop | 200 | INVALID_FORMAT |
| Niepełny JSON | length | 200 | TRUNCATED |

Komunikat dla pierwszego przypadku

„Model zwrócił nieprawidłowy JSON lub dane niezgodne ze schematem. Spróbuj ponownie.”

Komunikat dla drugiego przypadku

„Odpowiedź została ucięta. Spróbuj ponownie z krótszą wiadomością.”

Zwykły tekst odmowy bez sygnału refusal jest błędem formatu.
Odmowa oznaczona przez dostawcę polem refusal lub content-filter ma osobny kod REFUSED.
Kod 200 oznacza rozpoczęty transport strumieniowy. Nie oznacza poprawnej analizy.
Panel pokazuje komunikat error i nie pokazuje karty wyniku.
Testy potwierdzają brak result i text-result dla obu symulowanych błędów.
Nie ma obiektu z domyślną kategorią ani szkicu zastępującego błąd.

Wynik wykonania obejmuje 37 sprawdzeń i 0 rzeczywistych żądań sieciowych.
Globalny fetch w procesie testowym jest zablokowany, a licznik prób sieciowych
musi wynosić zero. Atrapy dostawcy i katalogu modeli są podawane jawnie.

## Adresy zewnętrzne

Przegląd kodu aplikacji i domyślnego adresu zainstalowanego adaptera wskazuje
dwa adresy używane przez serwer aplikacji.

| Adres | Cel |
| --- | --- |
| https://openrouter.ai/api/v1/chat/completions | Generowanie zwykłego czatu i analizy |
| https://openrouter.ai/api/v1/models | Publiczne metadane możliwości modelu przed analizą |

Dodatkowo lokalna telemetria frameworka Next.js ma status Enabled.
Kod zainstalowanego Next.js wskazuje
https://telemetry.nextjs.org/api/v1/record jako adres telemetrii narzędzi
developerskich i kompilacji. Nie jest to integracja biznesowa chatbota.

To inwentaryzacja kodu i lokalnej konfiguracji, nie zapis całego ruchu sieciowego
hostingu Vercel. Żaden z powyższych adresów nie został wywołany w testach atrap.
Wywołania /api/chat, /api/analyze i /api/session z przeglądarki trafiają
do tej samej aplikacji.

Aplikacja nie ma integracji wysyłającej e-maile, realizującej płatności
ani rezerwującej terminy. Kategorie billing i sales służą wyłącznie analizie
wiadomości i przygotowaniu szkiców.
