# Bookmark Sorter for YouTube

**English** · [Română](https://github.com/Stef4678/youtube-bookmark-sorter/blob/main/README.ro.md)

An **Eagle** ([eagle.cool](https://eagle.cool)) plugin that scans the items
saved in your library (video clips / URL bookmarks) from YouTube and
automatically sorts them into folders grouped by channel name:

```
Eagle library
└── YouTube
    ├── Channel Name 1
    │   ├── clip...
    │   └── clip...
    ├── Channel Name 2
    │   └── clip...
    └── Unavailable / Indisponibile  ← private/deleted clips (optional, follows the interface language; an existing folder under either name is reused)
```

The channel name is obtained for free, **with no API key**, from the public
YouTube oEmbed endpoint (`author_name`). Optionally, the plugin also adds
the channel name as a **tag** on the item.

The interface is available in **English (default)** and **Romanian** —
pick the language in Settings; the choice persists between sessions.

## Screenshots

![Plugin window — sort button, language selector and toggles](screenshots/screenshot1.png)

## Plugin structure

```
Eagle-item-categorizer/          ← the folder you import into Eagle
├── manifest.json                ← the Eagle plugin manifest
├── logo.png                     ← logo (256×256, generated)
├── index.html                   ← the plugin window (UI)
├── css/
│   └── style.css                ← styles (adapted to the Eagle theme)
├── js/
│   └── app.js                   ← logic: eagle.item / eagle.folder / oEmbed
├── tools/
│   ├── generate_logo.py         ← regenerates logo.png (requires Pillow)
│   └── test_eagle_mock.js       ← tests with a mock of the Eagle API (Node)
├── README.ro.md                 ← Romanian documentation
└── README.md                    ← this file (English documentation)
```

## Installation in Eagle (Developer → Import Local Plugin)

1. Open the **Eagle** application.
2. Go to the **Developer** menu (top) → **Import Local Plugin...**
   (in some versions: `Plugins → Developer → Import Local Plugin`).
3. Select the **`Eagle-item-categorizer`** folder (the one containing
   `manifest.json`) and confirm the import.
4. The **“Bookmark Sorter for YouTube”** plugin appears in the plugin list.
   Start it from the menu (or pin it for quick access: click the plugin
   name → it adds itself to the plugins bar).

> If you previously imported it under a different name/folder and reimport
> it, Eagle updates it keeping the same manifest `id`
> (`youtube.bookmark.sorter`). Note: changing the `id` from the old
> versions (`eagle.youtube.bookmark.sorter`) makes Eagle see the plugin as
> a new one — uninstall the old version first, then import the folder again.

## Usage

### Manual sorting

Press the **“Sort all YouTube links now”** button. The plugin scans every
library item, moves YouTube clips into `YouTube / <Channel Name>` and shows
progress (“Processing 12/45…”) plus the final report (moved, new folders,
unavailable, already sorted, errors).

### Automatic sorting

Enable the **“Automatic sorting”** toggle (on by default). Eagle does not
expose an “item added” event, so the plugin checks the library:

- on every change reported by Eagle (`eagle.onLibraryChanged`), debounced
  by 3 s (when you import many items at once, it does not sort dozens of
  times);
- plus a safety check every 60 s, **only while the plugin window is open
  and the toggle is ON**.

**Important:** auto mode sorts **new items only** (persistent baseline
between sessions). It does not reprocess the old stock on startup — for
the stock you use the manual button. During a sort, the **“Stop sorting”**
button stops the process after the current item.

### If the plugin “does not start” / looks frozen

The plugin follows the official Eagle lifecycle: the interface starts with
no API calls, then the API is used **only after the `plugin-create`
event**. Eagle refuses any `eagle.item`/`eagle.folder` call before it
(“This method can only be used after the `plugin-create` event is
triggered”) — the plugin blocks such calls on purpose and shows them in
the log. The correct order of log lines is:

1. `The window has opened...` (from `index.html`)
2. `Diagnostic index.html OK — the window loaded the page. Checking js/app.js…`
3. `Interface started. Waiting for the Eagle plugin-create event…`
4. `Boot JS executed. Registering Eagle handlers (no API calls yet)…`
5. `Handler registered: eagle.onPluginCreate.`
6. `Handler registered: eagle.onPluginRun.`
7. `plugin-create event received (...). The Eagle API is available.`
8. `Plugin started (plugin-create). The library is ready for sorting.`
9. `Subscribed to eagle.onLibraryChanged.`
10. `Automatic mode ready (...): N known items...`

If line 2→3 is missing, `js/app.js` did not run (cache/stale processes).
If you see `WARNING: js/app.js did not start...`, same thing. If the log
stops at “Still waiting for the plugin-create event...”, Eagle has not yet
fired the event on that window — close and reopen the plugin after a full
restart. In both cases:

1. **Fully restart Eagle:** close the window and the tray icon (right-click
   the Eagle icon in the bottom-right corner → Quit/Exit), then reopen it.
   Eagle keeps background processes that can hold the old plugin in memory.
2. **Reimport the folder** (`Developer → Import Local Plugin...` →
   `Eagle-item-categorizer`). If an old version is installed, remove it
   first (Remove) and import again — verify it shows version **1.0.8**.
   (The manifest follows the current official schema: `"platform": "all"`,
   `"arch": "all"`, the window declared in `"main"` — see
   https://developer.eagle.cool/plugin-api/tutorial/manifest)
3. If the log stops before `Plugin started...`, open **DevTools with F12**
   (the plugin window must be open and focused — click into it first).
   Per the official documentation
   (https://developer.eagle.cool/plugin-api/get-started/debugging):
   “After opening the plugin, press the F12 key to open the DevTools".
   In DevTools, go to the **Console** tab and send the displayed error +
   the log lines.

YouTube items saved recently (e.g. via the Eagle browser extension) are
thus moved automatically into the channel folder, with no intervention.

### Toggles

- **Language** (default **English**): selector in Settings — English or
  Română. All interface and log texts switch instantly, with no restart;
  the choice persists (localStorage).

- **“Unavailable clips → ‘Unavailable’”** (on by default): private/deleted
  clips (oEmbed answers 401/403/404) go to
  `YouTube / Unavailable` (or `Indisponibile` in Romanian; an existing
  folder under either name is reused). Disabled = they stay untouched.
- **“Add channel name as tag”** (on by default): in addition to the
  folder, the item gets the channel-name tag (e.g. `Rick Astley`).

Settings persist between sessions (localStorage, per plugin window).

## How it works

1. **URL recognition** (`item.url`): `youtube.com` (watch, Shorts, Live,
   Embed), `m.youtube.com`, `music.youtube.com`, `youtube-nocookie.com`
   and `youtu.be/<id>`.
2. **Shortlinks** `bit.ly`, `tinyurl.com`, `t.co`: the plugin follows the
   HTTP redirects (`fetch` with `redirect: 'follow'`, 10 s timeout) to the
   final URL and extracts the video ID from there.
3. **Channel name:** `GET https://www.youtube.com/oembed?url=<watch>?v=<id>&format=json`
   → `author_name`, cleaned of characters invalid in folder names
   (`\ / : * ? " < > |`), multiple spaces and residue, truncated to 80
   characters.
4. **Folders** (`eagle.folder`): looks for “YouTube” at the root
   (`eagle.folder.getAll()`), creates it if missing
   (`eagle.folder.create()`), then the channel subfolder
   (`eagle.folder.createSubfolder()`). Cache + deduplication of concurrent
   calls = **zero duplicate folders**.
5. **Move** (`eagle.item`): sets `item.folders = [folderId]` (and
   `item.tags` if enabled), then `await item.save()`.

## Safety and performance

- Items already inside a “YouTube” subfolder are skipped when sorting —
  running the button twice reprocesses nothing.
- The same `videoId` is queried only once per session (cache).
- 300 ms pause between requests; on HTTP 429 (rate limit) it retries once
  after 2 s. Transient errors (network, 5xx) leave the item untouched.
- Moving replaces the item’s folder list with the channel folder
  (`item.folders = [id]`); if you want to ALSO keep the previous folders,
  change `[id]` to `[...new Set([...(item.folders || []), id])]` in
  `processItem` in `js/app.js`.

## Testing

1. **Quick test with the mock (Node):** simulates the Eagle API and runs
   the full sort without the Eagle application:

   ```powershell
   node tools/test_eagle_mock.js
   ```

2. **Test in Eagle:** save a few YouTube bookmarks into the library
   (Ctrl+Shift+S from the browser, or manually add an item with URL
   `https://www.youtube.com/watch?v=...`), open the plugin and press the
   sort button. Check the newly created “YouTube” folder and the report.
3. **Automatic test:** leave the plugin open with the toggle ON, save a new
   clip from the browser — after ~3 s it should appear moved into the
   channel folder and you should see the line in the plugin log.

### Eagle APIs used

`eagle.onPluginCreate`, `eagle.onPluginRun`, `eagle.onLibraryChanged`,
`eagle.item.get()`, `eagle.folder.getAll()`,
`eagle.folder.create({ name })`, `eagle.folder.createSubfolder(id, { name })`,
`item.folders`, `item.tags`, `await item.save()`.

## Regenerating the logo

```powershell
python tools/generate_logo.py
```

(from the project root; requires `pip install Pillow`.)

## Notes / known limitations

- Channel pages (`/@Name`) or playlists without `v=` are intentionally
  ignored — sorting is per-clip.
- The item URL is not rewritten; only the folder/tags change.
- `index.html` is the plugin’s main window (declared in `main.url` in the
  manifest) and uses Eagle theme variables (`--color-*`) with neutral
  fallbacks for dark/light.
- Documentation: this English file (`README.md`) and the Romanian
  `README.ro.md` are kept in sync.

## Trademark note

Not affiliated with or endorsed by YouTube or Google LLC. YouTube is a trademark of Google LLC.

## License

[MIT](https://github.com/Stef4678/youtube-bookmark-sorter/blob/main/LICENSE) Copyright (c) 2026 Kerekes Stefan
