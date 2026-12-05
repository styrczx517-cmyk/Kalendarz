# Private Calendar — Premium

Responsywna aplikacja React + TypeScript + Vite do prywatnego planowania. Wykorzystuje Tailwind CSS, Supabase/PostgreSQL, FullCalendar, React Router, Zustand, TanStack Query, Tiptap, Recharts, Lucide, date-fns, React Hook Form, Zod, Dexie, Sonner i PWA. Supabase jest źródłem prawdy dla danych użytkownika. Dexie przechowuje wyłącznie oczekujące wpisy nawyków przy braku sieci, a `localStorage` — preferencję motywu.

## Uruchomienie

Wymagany jest Node.js 20.19+ lub 22.12+.

```powershell
npm install
Copy-Item .env.example .env.local
```

W `.env.local` ustaw:

- `VITE_SUPABASE_URL` — URL projektu Supabase.
- `VITE_SUPABASE_ANON_KEY` — klucz anon/publishable projektu.

Wartości z prefiksem `VITE_` są dostępne w przeglądarce. **Nigdy nie wpisuj tu klucza `service_role` ani innych sekretów serwerowych.**

W katalogu `supabase/migrations` znajduje się początkowa migracja PostgreSQL. Zastosuj ją do własnego projektu, np. przez Supabase CLI:

```powershell
npx supabase login
npx supabase link --project-ref TWOJ_PROJECT_REF
npx supabase db push
```

W panelu Supabase włącz Email w Authentication. Ustaw adres URL aplikacji i dozwolone adresy przekierowań w ustawieniach URL Authentication. Rejestracja wymaga potwierdzenia e-mail, jeśli potwierdzanie adresu jest włączone w ustawieniach projektu.

Po uzupełnieniu `.env.local` uruchom:

```powershell
npm run dev
```

Bez skonfigurowanego Supabase aplikacja pokazuje instrukcję konfiguracji — nie przechodzi w tryb demonstracyjny i nie udaje, że zapisuje dane.

## Bezpieczne publikowanie

Nie publikuj pliku `.env.local` i nie umieszczaj w kodzie klucza `service_role`.

1. Uruchom `npm run build`.
2. Wdróż katalog `dist/` na Netlify lub Cloudflare Pages.
3. Dla React Router dodaj przepisywanie SPA:
   - Netlify: plik `_redirects` z treścią `/* /index.html 200`.
   - Cloudflare Pages: wszystkie ścieżki kieruj do `index.html`.
4. Dodać zmienne środowiskowe builda:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
5. W Supabase Dashboard → Authentication → URL Configuration dodaj produkcyjny adres do **Site URL** i **Redirect URLs**, np. `https://twoja-domena.pl/**`.
6. Zanim udostępnisz aplikację publicznie, włącz potwierdzanie e-mail i sprawdź polityki RLS.
7. Access Tokeny CLI i klucze serwerowe należy trzymać poza repozytorium i frontendem.
8. Aby włączyć administracyjne ustawianie haseł tymczasowych, wdroż Edge Function:

   ```powershell
   npx supabase functions deploy admin-set-user-password --project-ref TWOJ_PROJECT_REF
   ```

   Funkcja weryfikuje sesję, rolę oraz uprawnienie do zarządzania użytkownikami po stronie serwera. Klucz `service_role` musi pozostać wyłącznie w sekretach Supabase Functions i nigdy nie może trafić do `.env.local`, Cloudflare Pages ani kodu frontendowego.

## Polecenia

- `npm run dev` — serwer deweloperski.
- `npm run build` — kontrola TypeScript i build produkcyjny.
- `npm run lint` — Oxlint.
- `npm test` — testy logiki streaków i łączenia zapisów offline.
- `npm run preview` — podgląd builda.

## Zaimplementowane moduły

- Rejestracja, potwierdzanie e-mail (zależne od ustawień Supabase), logowanie, wylogowanie i reset hasła przez Supabase Auth.
- Ochrona dostępu do modułów przez stan sesji Supabase.
- Kalendarz FullCalendar: widoki miesiąca, tygodnia, dnia, agenda i rok; tworzenie, edycja, usuwanie, zmiana koloru i priorytetu oraz przeciąganie wydarzeń.
- Prywatne zadania z terminem, priorytetem i statusem.
- Habit tracker z celami tygodniowymi, historią postępu, seriami regularności i kolejką offline dla wpisów wykonania.
- Prywatne wpisy nastroju, refleksje, historia i podsumowanie ostatnich 90 dni; statystyki nie są diagnozą.
- Panel administracyjny ma role OWNER, ADMIN, MODERATOR, USER i GUEST. OWNER i ADMIN zarządzają kontami, MODERATOR ma dostęp do zagregowanego dashboardu, a dashboard nie ujawnia prywatnej treści. OWNER może edytować domyślną macierz uprawnień, a OWNER/ADMIN mogą nadawać indywidualne uprawnienia.
- Dostęp modułów jest kontrolowany przez `role_permissions`, `user_permission_overrides` i restrykcyjne polityki RLS. USER ma dostęp do własnych modułów, GUEST może tylko czytać kalendarze i wydarzenia, które już zostały mu udostępnione. Role ADMIN nie mogą nadać ani odebrać roli OWNER; baza blokuje usunięcie ostatniego OWNER.
- Panel użytkowników ma wyszukiwanie, filtry, sortowanie i paginację po stronie serwera; osobno pokazuje status konta (aktywne/zablokowane/oczekujące), weryfikację adresu e-mail, ostatnie logowanie oraz liczbę wydarzeń, zadań i notatek bez ujawniania ich treści. Zmiana roli wymaga potwierdzenia.
- Konto `styrczxpro@gmail.com` jest OWNER-em aplikacji. Migracja weryfikuje obecność tego konta i zachowuje pozostałe role administratorów jako ADMIN.
- Administrator może ustawić użytkownikowi hasło tymczasowe przez zabezpieczoną Supabase Edge Function; użytkownik nie jest automatycznie wylogowywany i powinien zmienić hasło po zalogowaniu.
- Ustawienia konta: edycja nazwy profilu, zmiana hasła i e-maila z potwierdzeniem, wybór motywu, wylogowanie z bieżącego lub wszystkich urządzeń.
- Prywatne notatki z formatowaniem Tiptap, listami, checklistami, linkami, tabelami, ulubionymi i przypinaniem; automatyczny zapis oraz wersje poprzedniej treści.
- Prywatny dziennik i liczniki dat.
- Przegląd statystyk, jasny/ciemny motyw oraz polski interfejs.
- PWA i tryb offline dla zasobów aplikacji (dane wymagają połączenia z Supabase).
- Migracja obejmuje moduły danych, ograniczenia i RLS; wpisy dziennika oraz prywatne notatki są odseparowane od współdzielonych kalendarzy.
- Druga migracja dodaje prywatne tabele `habits`, `habit_logs` i `mood_entries`.

## Postęp etapów

- Fundament projektu, motywy, PWA, Supabase Auth oraz schemat kalendarza: przygotowane.
- Kalendarz, wydarzenia, zadania, notatki i podstawowy dziennik: przygotowane jako pierwsze wersje.
- Habits tracker i prywatny mood tracker: zaimplementowane z walidacją Zod, formularzami React Hook Form, RLS i lokalną kolejką offline dla wpisów nawyków.
- Admin V2 — etap dashboardu, katalogu użytkowników oraz systemu ról i uprawnień: implementacja lokalna; wymaga zastosowania nowych migracji i wdrożenia Edge Function po ich zatwierdzeniu.
- Kolejne etapy: współdzielenie i zaproszenia, Personal Vault/Storage, powiadomienia, import/eksport i backupy, projekty, pełny Time Manager, widżety, wyszukiwanie globalne, rozbudowane statystyki i dalsze scenariusze offline.

## Zakres i bezpieczeństwo

To działająca baza produktu rozwijana etapami, a nie deklaracja ukończenia wszystkich funkcji z pełnej specyfikacji. Offline dotyczy obecnie kolejki wpisów nawyków; pozostałe dane wymagają połączenia. Zaproszenia i akceptowanie członków kalendarza, role zarządzane z UI, załączniki w Supabase Storage, powiadomienia, import/eksport, kopie zapasowe, 2FA, projekty, pełny Time Manager, rozbudowane cykliczne wydarzenia, podzadania, archiwum/kosz oraz rozbudowana historia wymagają kolejnych etapów. W aplikacji nie ma dla nich atrap przycisków.

RLS musi pozostać włączone. Tabele `journal_entries`, `tasks`, liczniki i prywatne notatki ograniczają dostęp do właściciela. Współdzielone notatki wymagają `scope = 'shared'` i członkostwa kalendarza; dziennik nie ma powiązania z kalendarzem. Polityki RLS nie zastępują konfiguracji dostępu do Supabase Storage ani kopii zapasowych projektu.
