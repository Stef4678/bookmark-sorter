# Bookmark Sorter for YouTube

[English](https://github.com/Stef4678/youtube-bookmark-sorter/blob/main/README.md) · **Română**

Plugin pentru **Eagle** ([eagle.cool](https://eagle.cool)) care scanează
elementele salvate în bibliotecă (clipuri video / bookmark-uri URL) de pe
YouTube și le sortează automat în foldere grupate după numele canalului:

```
Biblioteca Eagle
└── YouTube
    ├── Nume Canal 1
    │   ├── clip...
    │   └── clip...
    ├── Nume Canal 2
    │   └── clip...
        ├── Unavailable / Indisponibile  ← clipuri private/șterse (opțional, după limbă; dacă există deja un folder cu unul dintre nume, e refolosit)
```

Numele canalului este obținut gratuit, **fără API key**, din endpoint-ul
public YouTube oEmbed (`author_name`). Opțional, pluginul adaugă și numele
canalului ca **tag** pe element.

## Capturi de ecran

![Fereastra pluginului — buton de sortare, selector de limbă și comutatoare](screenshots/screenshot1.png)

## Structura pluginului

```
Eagle-item-categorizer/          ← folderul pe care îl imporțial în Eagle
├── manifest.json                ← manifestul pluginului Eagle
├── logo.png                     ← logo (256×256, generat)
├── index.html                   ← fereastra pluginului (UI)
├── css/
│   └── style.css                ← stiluri (adaptate temei Eagle)
├── js/
│   └── app.js                   ← logica: eagle.item / eagle.folder / oEmbed
├── tools/
│   ├── generate_logo.py         ← regenerează logo.png (necesită Pillow)
│   └── test_eagle_mock.js       ← teste cu mock al API-ului Eagle (Node)
├── README.ro.md                 ← documentația în română (acest fișier)
└── README.md                    ← documentație în engleză
```

## Instalare în Eagle (Developer → Import Local Plugin)

1. Deschide aplicația **Eagle**.
2. Mergi la meniul **Developer** (sus) → **Import Local Plugin...**
   (în unele versiuni: `Plugins → Developer → Import Local Plugin`).
3. Selectează folderul **`Eagle-item-categorizer`** (cel care conține
   `manifest.json`) și confirmă importul.
4. Pluginul **„Bookmark Sorter for YouTube”** apare în lista de pluginuri.
   Pornește-l din meniu (sau fixează-l pentru acces rapid: click pe numele
   pluginului → îl adaugă la bara de pluginuri).

> Dacă l-ai importat deja o dată sub alt nume/folder și îl reimporti, Eagle
> îl actualizează păstrând același `id` din manifest
> (`youtube.bookmark.sorter`). Atenție: schimbarea `id`-ului față de
> versiunile vechi (`eagle.youtube.bookmark.sorter`) face ca Eagle să vadă
> pluginul ca unul nou — dezinstalează mai întâi versiunea veche, apoi
> importă folderul din nou.

## Folosire

### Sortare manuală

Apasă butonul **„Sortează toate link-urile YouTube acum”**. Pluginul
scanează toate elementele bibliotecii, mută clipurile YouTube în
`YouTube / <Nume Canal>` și afișează progresul („Se procesează 12/45…”) +
raportul final (mutate, foldere noi, indisponibile, deja sortate, erori).

### Sortare automată

Activează comutatorul **„Sortare automată”** (implicit activ). Eagle nu
expune un eveniment „element adăugat”, așa că pluginul verifică biblioteca:

- la fiecare schimbare semnalată de Eagle (`eagle.onLibraryChanged`),
  cu debounce de 3 s (când importi multe elemente odată, nu sortează de
  zeci de ori);
- plus o verificare periodică de siguranță la 60 s, **doar cât timp
  fereastra pluginului este deschisă și toggle-ul este ON**.

**Important:** modul automat sortează **doar elementele noi** (baseline
persistent între sesiuni). Nu reprocesează stocul vechi la pornire — pentru
stoc folosești butonul manual. În timpul unei sortări, butonul
**„Oprește sortarea”** oprește procesul după elementul curent.

### Dacă pluginul „nu pornește” / pare înțepenit

Pluginul respectă ciclul de viață oficial Eagle: interfața pornește fără
apeluri API, apoi API-ul este folosit **numai după evenimentul
`plugin-create`**. Eagle refuză orice apel `eagle.item`/`eagle.folder`
înainte de el („This method can only be used after the `plugin-create`
event is triggered”) — pluginul blochează preventiv astfel de apeluri și
le arată în jurnal. Ordinea corectă a liniilor:

1. `Fereastra s-a deschis...` (din `index.html`)
2. `Diagnostic index.html OK — fereastra a încărcat pagina. Verific js/app.js…`
3. `Interfața a pornit. Aștept evenimentul Eagle plugin-create…`
4. `Boot JS executat. Înregistrez handlerii Eagle (fără apeluri API încă)…`
5. `Handler înregistrat: eagle.onPluginCreate.`
6. `Handler înregistrat: eagle.onPluginRun.`
7. `Eveniment plugin-create primit (...). API-ul Eagle este disponibil.`
8. `Plugin pornit (plugin-create). Biblioteca este pregătită pentru sortare.`
9. `Abonat la eagle.onLibraryChanged.`
10. `Mod automat pregătit (...): N elemente cunoscute...`

Dacă lipsește linia 2→3, `js/app.js` nu s-a executat (cache/procese vechi).
Dacă apare `ALERTĂ: js/app.js nu a pornit...`, la fel. Dacă jurnalul se
oprește la „Încă aștept evenimentul plugin-create...”, Eagle nu a declanșat
încă evenimentul pe acea fereastră — închide și redeschide pluginul după o
repornire completă. În ambele cazuri:

1. **Repornește complet Eagle:** închide fereastra și iconița din tray
   (click dreapta pe iconița Eagle din colțul dreapta-jos → Quit/Exit),
   apoi redeschide-l. Eagle păstrează procese în fundal care pot ține
   pluginul vechi în memorie.
2. **Reimportă folderul** (`Developer → Import Local Plugin...` →
   `Eagle-item-categorizer`). Dacă există o versiune veche instalată,
   scoate-o mai întâi (Remove) și importă din nou — verifică să arate
   versiunea **1.0.8**. (Manifestul urmează schema oficială curentă:
   `"platform": "all"`, `"arch": "all"`, fereastra declarată în `"main"` —
   vezi https://developer.eagle.cool/plugin-api/tutorial/manifest)
3. Dacă jurnalul se oprește înainte de `Plugin pornit...`, deschide
   **DevTools cu tasta F12** (fereastra pluginului trebuie să fie deschisă
   și să aibă focalizarea — click în ea mai întâi). Conform documentației
   oficiale (https://developer.eagle.cool/plugin-api/get-started/debugging):
   „After opening the plugin, press the F12 key to open the DevTools".
   În DevTools intră pe tab-ul **Console** și trimite eroarea afișată +
   liniile de jurnal.

Elementele YouTube salvate recent (ex: prin extensia de browser Eagle) sunt
astfel mutate automat în folderul canalului, fără intervenție.

### Comutatoare

- **Limba / Language** (implicit **English**): selector în setări — English sau Română. Toate textele din interfață și jurnal se schimbă instant, fără repornire; alegerea se păstrează (localStorage).

- **„Clipuri indisponibile → «Indisponibile»”** (implicit activ): clipurile
  private/șterse (oEmbed răspunde 401/403/404) merg în
  `YouTube / Indisponibile`. Dezactivat = rămân neatinse.
- **„Adaugă numele canalului ca tag”** (implicit activ): pe lângă folder,
  elementul primește tag-ul cu numele canalului (ex: `Rick Astley`).

Setările se păstrează între sesiuni (localStorage, per fereastră de plugin).

## Cum funcționează

1. **Recunoaștere URL** (`item.url`): `youtube.com` (watch, Shorts, Live,
   Embed), `m.youtube.com`, `music.youtube.com`, `youtube-nocookie.com` și
   `youtu.be/<id>`.
2. **Shortlink-uri** `bit.ly`, `tinyurl.com`, `t.co`: pluginul urmează
   redirect-urile HTTP (`fetch` cu `redirect: 'follow'`, timeout 10 s) până
   la URL-ul final și extrage ID-ul video de acolo.
3. **Numele canalului:** `GET https://www.youtube.com/oembed?url=<watch>?v=<id>&format=json`
   → `author_name`, curățat de caracterele invalide în nume de foldere
   (`\ / : * ? " < > |`), spații multiple și reziduuri, trunchiat la 80
   caractere.
4. **Foldere** (`eagle.folder`): caută „YouTube” în rădăcină
   (`eagle.folder.getAll()`), îl creează dacă lipsește
   (`eagle.folder.create()`), apoi subfolderul canalului
   (`eagle.folder.createSubfolder()`). Cache + deduplicare la apeluri
   concurente = **zero foldere duplicate**.
5. **Mutare** (`eagle.item`): setează `item.folders = [folderId]` (și
   `item.tags` dacă e activat), apoi `await item.save()`.

## Siguranță și performanță

- Elementele deja aflate într-un subfolder din „YouTube” sunt sărite la
  sortare — rularea butonului de două ori nu reprocesează nimic.
- Același `videoId` e interogat o singură dată per sesiune (cache).
- Pauză de 300 ms între cereri; la HTTP 429 (rate limit) reîncearcă o dată
  după 2 s. Erorile trecătoare (rețea, 5xx) lasă elementul neatins.
- Mutarea înlocuiește lista de foldere a elementului cu folderul canalului
  (`item.folders = [id]`); dacă vrei să PĂSTREZI și folderele anterioare,
  schimbă `[id]` în `[...new Set([...(item.folders || []), id])]` în
  `processItem` din `js/app.js`.

## Testare

1. **Test rapid cu mock (Node):** simulează API-ul Eagle și rulează
   sortarea completă fără aplicația Eagle:

   ```powershell
   node tools/test_eagle_mock.js
   ```

2. **Test în Eagle:** salvează câteva bookmark-uri YouTube în bibliotecă
   (Ctrl+Shift+S din browser, sau adaugă manual un element cu URL
   `https://www.youtube.com/watch?v=...`), deschide pluginul și apasă
   butonul de sortare. Verifică folderul „YouTube” nou creat și raportul.
3. **Test automat:** lasă pluginul deschis cu toggle-ul ON, salvează un
   clip nou din browser — după ~3 s ar trebui să apară mutat în folderul
   canalului și să vezi linia în jurnalul pluginului.

### API-uri Eagle folosite

`eagle.onPluginCreate`, `eagle.onPluginRun`, `eagle.onLibraryChanged`,
`eagle.item.get()`, `eagle.folder.getAll()`,
`eagle.folder.create({ name })`, `eagle.folder.createSubfolder(id, { name })`,
`item.folders`, `item.tags`, `await item.save()`.

## Regenerarea logo-ului

```powershell
python tools/generate_logo.py
```

(din rădăcina proiectului, necesită `pip install Pillow`.)

## Note / limită cunoscută

- Pagini de canal (`/@Nume`) sau playlist-uri fără `v=` sunt ignorate
  intenționat — sortarea e per-clip.
- URL-ul elementului nu este rescris; doar folderul/tag-urile se schimbă.
- `index.html` este fereastra principală a pluginului (declarată în
  `main.url` din manifest) și folosește variabilele de temă Eagle
  (`--color-*`) cu fallback-uri neutre pentru dark/light.

## Notă marcă comercială

Nu este afiliat și nu este aprobat de YouTube sau Google LLC. YouTube este o marcă comercială a Google LLC.

## Licență

[MIT](https://github.com/Stef4678/youtube-bookmark-sorter/blob/main/LICENSE) Copyright (c) 2026 Kerekes Stefan
