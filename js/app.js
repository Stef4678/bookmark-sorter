'use strict';

/* Bookmark Sorter for YouTube — Eagle plugin (eagle.cool)
 *
 * Scans Eagle library items that have a YouTube `url` and moves them into
 * folders grouped by channel name:
 *     YouTube / <Channel Name>
 * The channel name comes from the public YouTube oEmbed endpoint
 * (author_name), with no API key.
 *
 * Interface languages: English (default) and Romanian, selectable in
 * Settings and persisted in localStorage. Folder names created by the
 * plugin follow the selected language ("Unavailable" / "Indisponibile",
 * "Unknown Channel" / "Canal Necunoscut"); an existing folder under
 * either name is reused instead of creating a duplicate.
 *
 * Eagle Plugin API used:
 *   eagle.onPluginCreate(fn)               — the plugin window was created
 *   eagle.onPluginRun(fn)                  — the user started the plugin
 *   eagle.item.get() / eagle.item.getSelected()
 *   eagle.folder.getAll() / getAll(['recent'])
 *   eagle.folder.create({ name }) / eagle.folder.createSubfolder(id, { name })
 *   eagle.onLibraryChanged(fn)             — the library changed
 *   item.folders / item.tags / await item.save()
 *
 * IMPORTANT (official Eagle error): "This method can only be used after the
 * plugin-create event is triggered." So NO eagle.item/eagle.folder calls
 * before onPluginCreate. Lifecycle handlers are registered as soon as the
 * `eagle` global appears; API calls start only after plugin-create.
 *
 * Note: Eagle exposes no "item added" event, so auto mode periodically
 * checks the library (eagle.onLibraryChanged + safety timer) and sorts
 * only newly appeared YouTube items. The UI toggle turns it on/off;
 * settings persist in localStorage (per window).
 */

// ---------------------------------------------------------------------------
// Constants / Constante
// ---------------------------------------------------------------------------

const ROOT_TITLE = 'YouTube';
const UNAVAILABLE_TITLES = ['Unavailable', 'Indisponibile']; // EN + RO (reuse either)
const UNKNOWN_TITLES = ['Unknown Channel', 'Canal Necunoscut'];
const REQUEST_DELAY_MS = 300; // rate limiting between YouTube requests
const FETCH_TIMEOUT_MS = 10000;
const AUTO_CHECK_DELAY_MS = 3000; // debounce after eagle.onLibraryChanged
const AUTO_FALLBACK_MS = 60000; // safety check every 60 s (auto ON only)
const SEEN_KEY = 'eytbs-seen-ids'; // baseline: already-seen item IDs (localStorage)

const YOUTUBE_HOSTS = new Set([
	'youtube.com',
	'www.youtube.com',
	'm.youtube.com',
	'music.youtube.com',
	'www.youtube-nocookie.com',
	'youtube-nocookie.com'
]);

// Shorteners whose redirect we follow to the final URL.
// (youtu.be carries the video ID in the path, so it needs no request.)
const SHORTLINK_HOSTS = new Set([
	'bit.ly',
	'www.bit.ly',
	'tinyurl.com',
	'www.tinyurl.com',
	't.co'
]);

const SUPPORTED_HOSTS = new Set([...YOUTUBE_HOSTS, 'youtu.be', ...SHORTLINK_HOSTS]);

// ---------------------------------------------------------------------------
// Translations / Traduceri  (English = default, Română)
// ---------------------------------------------------------------------------

const STRINGS = {
	en: {
		subtitle: 'YouTube / Channel Name — automatic, no API key needed',
		processing: 'Processing {processed}/{total}…',
		sorting: 'Sorting…',
		sortNow: 'Sort all YouTube links now',
		stopSorting: 'Stop sorting',
		clearLog: 'Clear',
		languageTitle: 'Language',
		languageDesc: 'Interface language (English by default)',
		autoSortTitle: 'Automatic sorting',
		autoSortDesc: 'Periodically checks for new links and sorts them by itself',
		unavailableTitle: 'Unavailable clips → “Unavailable”',
		unavailableDesc: 'If disabled, deleted/private clips are left untouched',
		channelTagTitle: 'Add channel name as tag',
		channelTagDesc: 'E.g. the clip gets the “Rick Astley” tag in addition to the folder',
		reportTitle: 'Last sorting report',
		reportMoved: 'Items moved',
		reportFolders: 'New folders created',
		reportUnavailable: 'Unavailable moved',
		reportAlready: 'Already sorted (untouched)',
		reportErrors: 'Errors',
		logTitle: 'Log',
		reportWhen: 'Finished at {when} · processed {processed}/{total}',
		disclaimer: 'Not affiliated with or endorsed by YouTube or Google LLC. YouTube is a trademark of Google LLC.',
		folderApiUnavailable: 'Eagle folder API (eagle.folder) is not available in this window.',
		folderReadFailed: 'Reading folders failed: {message}',
		foldersInLibrary: 'Folders in library: {count} ({names})',
		noneYet: 'none yet',
		folderCreateFailed: 'Eagle could not create the folder “{title}”: {message}',
		folderCreateFailedNoMsg: 'Eagle could not create the folder “{title}”',
		folderCreated: 'Folder created: {title}',
		itemApiUnavailable: 'Eagle item API (eagle.item) is not available in this window.',
		readBlockedBeforeCreate: 'Reading blocked on purpose: the Eagle plugin-create event has not fired yet.',
		unnamedItem: 'unnamed item',
		scanningLibrary: 'Scanning the Eagle library…',
		noUnsortedLinks: 'No unsorted YouTube links to move.',
		manualStop: 'Sorting stopped manually.',
		errorAtItem: 'Error at “{name}”: {message}',
		movedPart: '{count} items moved',
		foldersPart: '{count} new folders created',
		unavailablePart: '{count} unavailable',
		errorsPart: '{count} errors',
		sortFinishedLog: 'Sorting finished: {moved} moved, {foldersCreated} new folders, {unavailable} unavailable, {errors} errors.',
		sortFailed: 'Sorting failed: {message}',
		sortingError: 'Sorting error: {message}',
		oembedHttp: 'YouTube oEmbed responded with HTTP {status}',
		oembedTooMany: 'YouTube oEmbed: too many attempts',
		autoReady: 'Automatic mode ready ({reason}): {count} known items. Only new items will be sorted automatically; use the sort button for the existing stock.',
		firstCheck: 'first check',
		pluginStart: 'plugin start',
		autoSortingNew: 'Auto-sorting ({reason}): {count} new item(s) to process.',
		autoSorted: 'Auto-sorted: “{name}” → YouTube / {channel}',
		newFolderSuffix: ' (new folder created)',
		autoSortedUnavailable: 'Auto-sorted (unavailable): “{name}” → YouTube / {title}',
		autoSortFailedFor: 'Auto-sorting failed for “{name}”: {message}',
		autoStopManual: 'Auto-sorting stopped manually.',
		autoStatus: 'Auto-sorting: {moved} items moved, {foldersCreated} new folders.',
		periodicCheck: 'periodic check',
		libraryChanged: 'library changed',
		toggleEnabled: 'toggle enabled',
		uiStarted: 'Interface started. Waiting for the Eagle plugin-create event…',
		manualSortStarted: 'Manual sorting started…',
		waitingForCreateClick: 'Still waiting for the Eagle “plugin-create” event — API clicks are blocked until then. If this persists, fully restart Eagle and reopen the plugin.',
		autoOn: 'Automatic sorting ENABLED: new YouTube items will be sorted automatically.',
		autoOff: 'Automatic sorting DISABLED.',
		unavailableOn: 'Unavailable clips will be moved to “YouTube / {title}”.',
		unavailableOff: 'Unavailable clips will be left untouched.',
		channelTagOn: 'The channel name will also be added as a tag on items.',
		channelTagOff: 'The channel-name tag will no longer be added.',
		stopRequested: 'Stop requested — sorting stops after the current item.',
		languageChanged: 'Language set to {language}.',
		pluginStarted: 'Plugin started ({source}). The library is ready for sorting.',
		sortButtonClick: 'sort button click',
		directCallTest: 'direct call (test)',
		pluginCreateReceived: 'plugin-create event received ({name}). The Eagle API is available.',
		pluginRunBeforeCreate: 'plugin-run event received before plugin-create — waiting for plugin-create before API calls.',
		subscribedLibraryChanged: 'Subscribed to eagle.onLibraryChanged.',
		subscribedLibraryChangedFallback: 'Subscribed to eagle.library.changed (fallback).',
		noLibraryEvent: 'No library event available (onLibraryChanged/library.changed missing) — periodic checks remain.',
		handlerRegistered: 'Handler registered: {name}.',
		bootErrorUi: 'Error binding the interface — see the console (F12).',
		bootJsExecuted: 'Boot JS executed. Registering Eagle handlers (no API calls yet)…',
		eagleGlobalMissing: 'The global `eagle` object did NOT appear in the window within 4 s. Check in the console (F12) whether js/app.js loaded and whether there are errors.',
		onPluginCreateMissing: 'Eagle API present, but eagle.onPluginCreate is missing — unexpected Eagle version; send a screenshot from the console.',
		stillWaitingCreate: 'Still waiting for the plugin-create event (normal if the window just opened). If it persists >5 s: fully close Eagle (including from the tray), reopen it and start the plugin again.',
		forcedStartNoCreate: 'Forced start without plugin-create (UI only, no API calls).',
		errorPrefix: 'Error: {message}',
		unknownError: 'unknown error'
	},
	ro: {
		subtitle: 'YouTube / Nume Canal — automat, fără API key',
		processing: 'Se procesează {processed}/{total}…',
		sorting: 'Se sortează…',
		sortNow: 'Sortează toate link-urile YouTube acum',
		stopSorting: 'Oprește sortarea',
		clearLog: 'Golește',
		languageTitle: 'Limba',
		languageDesc: 'Limba interfeței (engleză implicit)',
		autoSortTitle: 'Sortare automată',
		autoSortDesc: 'Verifică periodic link-urile noi și le sortează singur',
		unavailableTitle: 'Clipuri indisponibile → „Indisponibile”',
		unavailableDesc: 'Dacă e dezactivat, clipurile șterse/private rămân neatinse',
		channelTagTitle: 'Adaugă numele canalului ca tag',
		channelTagDesc: 'Ex: clipul primește tag-ul „Rick Astley” pe lângă folder',
		reportTitle: 'Raport ultima sortare',
		reportMoved: 'Elemente mutate',
		reportFolders: 'Foldere noi create',
		reportUnavailable: 'Indisponibile mutate',
		reportAlready: 'Deja sortate (neatinse)',
		reportErrors: 'Erori',
		logTitle: 'Jurnal',
		reportWhen: 'Finalizată la {when} · procesate {processed}/{total}',
		disclaimer: 'Nu este afiliat și nu este aprobat de YouTube sau Google LLC. YouTube este o marcă comercială a Google LLC.',
		folderApiUnavailable: 'API-ul Eagle pentru foldere (eagle.folder) nu este disponibil în această fereastră.',
		folderReadFailed: 'Citirea folderelor a eșuat: {message}',
		foldersInLibrary: 'Foldere în bibliotecă: {count} ({names})',
		noneYet: 'niciunul încă',
		folderCreateFailed: 'Eagle nu a putut crea folderul „{title}”: {message}',
		folderCreateFailedNoMsg: 'Eagle nu a putut crea folderul „{title}”',
		folderCreated: 'Folder creat: {title}',
		itemApiUnavailable: 'API-ul Eagle pentru elemente (eagle.item) nu este disponibil în această fereastră.',
		readBlockedBeforeCreate: 'Citire blocată preventiv: evenimentul Eagle plugin-create nu a fost declanșat încă.',
		unnamedItem: 'element fără nume',
		scanningLibrary: 'Scanarea bibliotecii Eagle…',
		noUnsortedLinks: 'Niciun link YouTube nesortat de mutat.',
		manualStop: 'Sortare oprită manuală.',
		errorAtItem: 'Eroare la „{name}”: {message}',
		movedPart: '{count} elemente mutate',
		foldersPart: '{count} foldere noi create',
		unavailablePart: '{count} indisponibile',
		errorsPart: '{count} erori',
		sortFinishedLog: 'Sortare finalizată: {moved} mutate, {foldersCreated} foldere noi, {unavailable} indisponibile, {errors} erori.',
		sortFailed: 'Sortarea a eșuat: {message}',
		sortingError: 'Eroare la sortare: {message}',
		oembedHttp: 'YouTube oEmbed a răspuns cu HTTP {status}',
		oembedTooMany: 'YouTube oEmbed: prea multe încercări',
		autoReady: 'Mod automat pregătit ({reason}): {count} elemente cunoscute. Doar elementele noi vor fi sortate automat; pentru stocul vechi folosește butonul de sortare.',
		firstCheck: 'prima verificare',
		pluginStart: 'pornire plugin',
		autoSortingNew: 'Auto-sortare ({reason}): {count} element(e) nou/nouă de procesat.',
		autoSorted: 'Auto-sortat: „{name}” → YouTube / {channel}',
		newFolderSuffix: ' (folder nou creat)',
		autoSortedUnavailable: 'Auto-sortat (indisponibil): „{name}” → YouTube / {title}',
		autoSortFailedFor: 'Auto-sortare eșuată pentru „{name}”: {message}',
		autoStopManual: 'Auto-sortare oprită manual.',
		autoStatus: 'Auto-sortare: {moved} elemente mutate, {foldersCreated} foldere noi.',
		periodicCheck: 'verificare periodică',
		libraryChanged: 'bibliotecă modificată',
		toggleEnabled: 'activare toggle',
		uiStarted: 'Interfața a pornit. Aștept evenimentul Eagle plugin-create…',
		manualSortStarted: 'Sortare pornită manual…',
		waitingForCreateClick: 'Aștept încă evenimentul Eagle „plugin-create” — click-urile API sunt blocate până atunci. Dacă mesajul persistă, repornește complet Eagle și redeschide pluginul.',
		autoOn: 'Sortare automată ACTIVATĂ: elementele YouTube noi vor fi sortate automat.',
		autoOff: 'Sortare automată DEZACTIVATĂ.',
		unavailableOn: 'Clipurile indisponibile vor fi mutate în „YouTube / {title}”.',
		unavailableOff: 'Clipurile indisponibile rămân neatinse.',
		channelTagOn: 'Numele canalului va fi adăugat și ca tag pe elemente.',
		channelTagOff: 'Tag-ul cu numele canalului nu va mai fi adăugat.',
		stopRequested: 'Cerere de oprire trimisă — sortarea se oprește după elementul curent.',
		languageChanged: 'Limba a fost setată la {language}.',
		pluginStarted: 'Plugin pornit ({source}). Biblioteca este pregătită pentru sortare.',
		sortButtonClick: 'click buton sortare',
		directCallTest: 'apel direct (test)',
		pluginCreateReceived: 'Eveniment plugin-create primit ({name}). API-ul Eagle este disponibil.',
		pluginRunBeforeCreate: 'Eveniment plugin-run primit înainte de plugin-create — aștept plugin-create pentru apelurile API.',
		subscribedLibraryChanged: 'Abonat la eagle.onLibraryChanged.',
		subscribedLibraryChangedFallback: 'Abonat la eagle.library.changed (fallback).',
		noLibraryEvent: 'Niciun eveniment de bibliotecă disponibil (onLibraryChanged/library.changed lipsesc) — rămâne verificarea periodică.',
		handlerRegistered: 'Handler înregistrat: {name}.',
		bootErrorUi: 'Eroare la legarea interfeței — vezi consola (F12).',
		bootJsExecuted: 'Boot JS executat. Înregistrez handlerii Eagle (fără apeluri API încă)…',
		eagleGlobalMissing: 'Obiectul global `eagle` NU a apărut în fereastră în 4 s. Verifică în consolă (F12) dacă js/app.js s-a încărcat și dacă există erori.',
		onPluginCreateMissing: 'API Eagle prezent, dar eagle.onPluginCreate lipsește — versiune Eagle neașteptată; trimite captura din consolă.',
		stillWaitingCreate: 'Încă aștept evenimentul plugin-create (normal dacă fereastra tocmai s-a deschis). Dacă persistă >5 s: închide complet Eagle (inclusiv din tray), redeschide-l și pornește din nou pluginul.',
		forcedStartNoCreate: 'Pornire forțată fără plugin-create (doar UI, fără apeluri API).',
		errorPrefix: 'Eroare: {message}',
		unknownError: 'eroare necunoscută'
	}
};

// ---------------------------------------------------------------------------
// App state / Starea aplicației
// ---------------------------------------------------------------------------

const state = {
	ready: false,
	eagleReady: false, // true ONLY after the Eagle plugin-create event
	isSorting: false,
	sortCancelled: false, // set by the "Stop sorting" button
	language: 'en', // English by default; 'ro' when the user picks Română
	autoSortEnabled: true,
	moveUnavailable: true,
	addChannelTag: true,
	lastReport: null,
	firstRunDone: false,
	seenIds: new Set(), // already-known YouTube items (auto baseline)
	seenPrimed: false // true after the first scan (baseline fixed)
};

let rootFolderId = null;
let autoTimer = null;
let autoScheduled = null;
const folderCache = new Map(); // lowercase(channel title) -> folder id
const folderPending = new Map(); // lowercase -> Promise<{id, created}>
const videoCache = new Map(); // videoId -> channel name | null

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function t(key, params) {
	const dict = STRINGS[state.language] || STRINGS.en;
	let text = dict[key] || STRINGS.en[key] || key;
	if (params) {
		for (const [name, value] of Object.entries(params)) {
			text = text.split(`{${name}}`).join(String(value));
		}
	}
	return text;
}

function unavailableTitle() {
	return state.language === 'ro' ? 'Indisponibile' : 'Unavailable';
}

function unknownTitle() {
	return state.language === 'ro' ? 'Canal Necunoscut' : 'Unknown Channel';
}

// ---------------------------------------------------------------------------
// Settings (localStorage — the plugin window has no chrome.storage)
// ---------------------------------------------------------------------------

function loadSettings() {
	try {
		const raw = localStorage.getItem('eytbs-settings');
		if (!raw) return;
		const saved = JSON.parse(raw);
		if (saved.language === 'en' || saved.language === 'ro') state.language = saved.language;
		if (typeof saved.autoSortEnabled === 'boolean') state.autoSortEnabled = saved.autoSortEnabled;
		if (typeof saved.moveUnavailable === 'boolean') state.moveUnavailable = saved.moveUnavailable;
		if (typeof saved.addChannelTag === 'boolean') state.addChannelTag = saved.addChannelTag;
	} catch {
		// Corrupted/rejected settings: keep the defaults (English).
	}
}

function saveSettings() {
	try {
		localStorage.setItem('eytbs-settings', JSON.stringify({
			language: state.language,
			autoSortEnabled: state.autoSortEnabled,
			moveUnavailable: state.moveUnavailable,
			addChannelTag: state.addChannelTag
		}));
	} catch {
		// localStorage unavailable: settings live only in the current session.
	}
}

// The "already seen" baseline persists between sessions, so on startup the
// plugin does not reprocess the whole old stock (the "frozen" feeling).
function loadSeenIds() {
	try {
		const raw = localStorage.getItem(SEEN_KEY);
		if (raw) state.seenIds = new Set(JSON.parse(raw));
	} catch {
		state.seenIds = new Set();
	}
}

function saveSeenIds() {
	try {
		localStorage.setItem(SEEN_KEY, JSON.stringify([...state.seenIds]));
	} catch {
		// localStorage unavailable/quota: the baseline stays in memory only.
	}
}

// ---------------------------------------------------------------------------
// UI (the DOM from index.html)
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);
const els = {};

function cacheElements() {
	els.sortBtn = $('sortBtn');
	els.sortBtnLabel = $('sortBtnLabel');
	els.progressSection = $('progressSection');
	els.progressText = $('progressText');
	els.progressPct = $('progressPct');
	els.progressBar = $('progressBar');
	els.progressTrack = document.querySelector('.progress-track');
	els.currentItem = $('currentItem');
	els.languageSelect = $('languageSelect');
	els.autoSortToggle = $('autoSortToggle');
	els.moveUnavailableToggle = $('moveUnavailableToggle');
	els.addChannelTagToggle = $('addChannelTagToggle');
	els.reportSection = $('reportSection');
	els.reportMoved = $('reportMoved');
	els.reportFolders = $('reportFolders');
	els.reportUnavailable = $('reportUnavailable');
	els.reportAlready = $('reportAlready');
	els.reportErrors = $('reportErrors');
	els.reportWhen = $('reportWhen');
	els.logList = $('logList');
	els.clearLogBtn = $('clearLogBtn');
	els.statusLine = $('statusLine');
	els.stopBtn = $('stopBtn');
}

function addLog(message) {
	if (!els.logList) return;
	const li = document.createElement('li');
	li.textContent = message;
	els.logList.prepend(li);
	while (els.logList.children.length > 40) els.logList.lastChild.remove();
}

function setStatus(message) {
	if (els.statusLine) els.statusLine.textContent = message || '';
}

function applyLanguage() {
	const lang = state.language === 'ro' ? 'ro' : 'en';
	state.language = lang;
	if (document.documentElement) document.documentElement.lang = lang;
	if (typeof document.querySelectorAll === 'function') {
		document.querySelectorAll('[data-i18n]').forEach((el) => {
			const key = el.getAttribute('data-i18n');
			if (key) el.textContent = t(key);
		});
	}
	if (els.languageSelect) els.languageSelect.value = lang;
	if (els.stopBtn) els.stopBtn.textContent = t('stopSorting');
	if (els.clearLogBtn) els.clearLogBtn.textContent = t('clearLog');
	renderAll();
	if (state.lastReport) renderReport(state.lastReport);
}

function renderProgress(processed, total, currentTitle) {
	if (!els.progressBar) return;
	const pct = total > 0 ? Math.round((processed / total) * 100) : 0;
	els.progressSection.hidden = false;
	els.progressText.textContent = t('processing', { processed, total });
	els.progressPct.textContent = `${pct}%`;
	els.progressBar.style.width = `${pct}%`;
	if (els.progressTrack) els.progressTrack.setAttribute('aria-valuenow', String(pct));
	if (currentTitle) {
		els.currentItem.textContent = currentTitle;
		els.currentItem.title = currentTitle;
	}
}

function renderReport(report) {
	if (!report || !els.reportMoved) return;
	els.reportMoved.textContent = String(report.moved || 0);
	els.reportFolders.textContent = String(report.foldersCreated || 0);
	els.reportUnavailable.textContent = String(report.unavailableMoved || 0);
	els.reportAlready.textContent = String(report.alreadySorted || 0);
	els.reportErrors.textContent = String(report.errors || 0);
	els.reportSection.hidden = false;
	if (report.finishedAt) {
		const when = new Date(report.finishedAt);
		const locale = state.language === 'ro' ? 'ro-RO' : 'en-US';
		els.reportWhen.textContent = t('reportWhen', {
			when: when.toLocaleString(locale),
			processed: report.processed,
			total: report.total
		});
	}
}

function renderAll() {
	if (els.autoSortToggle) els.autoSortToggle.checked = state.autoSortEnabled;
	if (els.moveUnavailableToggle) els.moveUnavailableToggle.checked = state.moveUnavailable;
	if (els.addChannelTagToggle) els.addChannelTagToggle.checked = state.addChannelTag;
	if (els.sortBtn) {
		els.sortBtn.disabled = state.isSorting || !state.ready;
		els.sortBtnLabel.textContent = state.isSorting ? t('sorting') : t('sortNow');
	}
	if (els.stopBtn) els.stopBtn.hidden = !state.isSorting;
	if (els.progressSection) els.progressSection.hidden = !state.isSorting;
}

// ---------------------------------------------------------------------------
// YouTube URLs: host recognition + video ID extraction
// ---------------------------------------------------------------------------

function parseUrl(raw) {
	try {
		return new URL(raw);
	} catch {
		return null;
	}
}

function isSupportedUrl(raw) {
	const url = parseUrl(raw);
	return Boolean(url) && SUPPORTED_HOSTS.has(url.hostname.toLowerCase());
}

function extractVideoId(raw) {
	const url = parseUrl(raw);
	if (!url) return null;
	const host = url.hostname.toLowerCase();
	let id = null;

	if (host === 'youtu.be') {
		id = url.pathname.split('/').filter(Boolean)[0] || null;
	} else if (YOUTUBE_HOSTS.has(host)) {
		const segments = url.pathname.split('/').filter(Boolean);
		if (segments[0] === 'shorts' || segments[0] === 'live' ||
			segments[0] === 'embed' || segments[0] === 'v') {
			id = segments[1] || null;
		} else {
			id = url.searchParams.get('v');
		}
	}

	return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

function sanitizeChannelName(name) {
	const cleaned = String(name || '')
		.normalize('NFC')
		.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[. ]+$/, '')
		.slice(0, 80)
		.trim();
	return cleaned || unknownTitle();
}

// ---------------------------------------------------------------------------
// Network: shortlink resolution + channel name via oEmbed
// ---------------------------------------------------------------------------

async function fetchWithTimeout(url, options = {}) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
	try {
		return await fetch(url, { ...options, signal: controller.signal });
	} finally {
		clearTimeout(timer);
	}
}

// Follows redirects for bit.ly / tinyurl / t.co to the final YouTube URL.
// youtu.be and youtube.com already expose the ID, so no request needed.
async function resolveFinalUrl(raw) {
	const url = parseUrl(raw);
	if (!url || !SHORTLINK_HOSTS.has(url.hostname.toLowerCase())) return raw;
	try {
		const response = await fetchWithTimeout(raw, {
			method: 'GET',
			redirect: 'follow',
			credentials: 'omit'
		});
		const finalUrl = response.url || raw;
		if (response.body) response.body.cancel().catch(() => {});
		return finalUrl;
	} catch {
		return raw; // fall back to the original URL
	}
}

// Channel name from oEmbed, or null for private/deleted clips.
// Throws on transient errors (network, 5xx, 429 after retry) — the caller
// leaves the item untouched instead of misclassifying it.
async function fetchChannelName(videoId) {
	const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
	const oembedUrl =
		`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

	for (let attempt = 0; attempt < 2; attempt++) {
		const response = await fetchWithTimeout(oembedUrl, { credentials: 'omit' });

		if (response.ok) {
			const data = await response.json().catch(() => null);
			return data && data.author_name ? sanitizeChannelName(data.author_name) : null;
		}
		if (response.status === 401 || response.status === 403 || response.status === 404) {
			return null; // private, embedding disabled, or deleted
		}
		if (response.status === 429 && attempt === 0) {
			await delay(2000); // rate limit: pause and retry once
			continue;
		}
		throw new Error(t('oembedHttp', { status: response.status }));
	}
	throw new Error(t('oembedTooMany'));
}

// ---------------------------------------------------------------------------
// Eagle folders: YouTube / <Channel>, no duplicates (eagle.folder)
// ---------------------------------------------------------------------------

let foldersDiagnosticsLogged = false;

// Reads ALL Eagle folders, whatever shape the API returns:
//  - eagle.folder.getAll() may be sync (tree with nested .children)
//    or return a Promise;
//  - some versions return a FLAT list (each folder has .parent and
//    .childrenIds, with no nested objects).
// We normalize everything into a flat list of { id, name, parent, children[] }.
async function getAllFoldersFlat() {
	let raw = null;
	const folderApi = getEagleFolderApi();
	if (!folderApi) {
		addLog(t('folderApiUnavailable'));
		return [];
	}
	try {
		raw = await folderApi.getAll();
	} catch (error) {
		console.warn('[Bookmark Sorter for YouTube] eagle.folder.getAll():', error.message);
		addLog(t('folderReadFailed', { message: error.message }));
		raw = [];
	}
	if (!Array.isArray(raw)) raw = raw ? [raw] : [];

	const flat = [];
	const byId = new Map();
	const walk = (folders, parentId) => {
		for (const folder of folders || []) {
			if (!folder || !folder.id) continue;
			const node = {
				id: folder.id,
				name: folder.name || '',
				parent: folder.parent !== undefined && folder.parent !== null ? folder.parent : (parentId || null)
			};
			if (!byId.has(node.id)) {
				byId.set(node.id, node);
				flat.push(node);
			}
			if (Array.isArray(folder.children) && folder.children.length) {
				walk(folder.children, node.id);
			}
		}
	};
	walk(raw, null);

	// Rebuild parent -> children links from the flat list (needed for
	// FLAT shapes, where .children does not exist at all).
	for (const node of flat) node.children = [];
	for (const node of flat) {
		if (node.parent && byId.has(node.parent)) byId.get(node.parent).children.push(node);
	}

	if (!foldersDiagnosticsLogged) {
		foldersDiagnosticsLogged = true;
		const names = flat.map((f) => f.name).join(', ') || t('noneYet');
		addLog(t('foldersInLibrary', { count: flat.length, names }));
	}

	return flat;
}

// Sync alias kept for compatibility (used only in fallbacks).
function allFoldersFlat() {
	return [];
}

function folderNameOf(node) {
	return String((node && node.name) || '').trim();
}

function isRootFolderNamed(node, title) {
	return node && !node.parent && folderNameOf(node).toLowerCase() === title.toLowerCase();
}

async function findRootFolder() {
	const flat = await getAllFoldersFlat();
	return flat.find((f) => isRootFolderNamed(f, ROOT_TITLE)) || null;
}

async function findChildFolder(rootId, title) {
	const flat = await getAllFoldersFlat();
	const key = title.toLowerCase();
	return flat.find(
		(f) => f.parent === rootId && folderNameOf(f).toLowerCase() === key
	) || null;
}

async function ensureRootFolder() {
	if (rootFolderId) {
		const flat = await getAllFoldersFlat();
		const cached = flat.find((f) => f.id === rootFolderId);
		if (cached) return cached;
		rootFolderId = null;
		folderCache.clear();
	}

	const existing = await findRootFolder();
	if (existing) {
		rootFolderId = existing.id;
		return existing;
	}

	const folderApi = getEagleFolderApi();
	if (!folderApi) throw new Error(t('folderApiUnavailable'));
	// Official Eagle signature: create({ name }) -> Promise<folder>.
	let created;
	try {
		created = await folderApi.create({ name: ROOT_TITLE });
	} catch (error) {
		throw new Error(t('folderCreateFailed', { title: ROOT_TITLE, message: error.message || error }));
	}
	if (!created || !created.id) {
		// Some versions may confirm creation without returning the folder:
		// check the library before declaring failure.
		const afterCreate = await findRootFolder();
		if (!afterCreate) throw new Error(t('folderCreateFailedNoMsg', { title: ROOT_TITLE }));
		rootFolderId = afterCreate.id;
		addLog(t('folderCreated', { title: ROOT_TITLE }));
		return afterCreate;
	}
	rootFolderId = created.id;
	addLog(t('folderCreated', { title: ROOT_TITLE }));
	return created;
}

// { id, created } — concurrent calls for the same channel share the same
// in-flight promise, so no duplicate folders are created. `alternateTitles`
// lets the Unavailable folder be found under either language's name.
async function ensureChannelFolder(title, alternateTitles = []) {
	const key = title.toLowerCase();

	if (folderCache.has(key)) {
		const flatNow = await getAllFoldersFlat();
		const cached = flatNow.find((f) => f.id === folderCache.get(key));
		if (cached) return { id: cached.id, created: false };
		folderCache.delete(key); // folder deleted meanwhile
	}

	let isCreator = false;
	if (!folderPending.has(key)) {
		isCreator = true;
		folderPending.set(key, (async () => {
			const root = await ensureRootFolder();
			let existingChild = await findChildFolder(root.id, title);
			if (!existingChild) {
				for (const alt of alternateTitles) {
					if (alt.toLowerCase() === key) continue;
					existingChild = await findChildFolder(root.id, alt);
					if (existingChild) break;
				}
			}
			if (existingChild) {
				folderCache.set(key, existingChild.id);
				return { id: existingChild.id, created: false };
			}
			const folderApi = getEagleFolderApi();
			if (!folderApi) throw new Error(t('folderApiUnavailable'));
			// Official Eagle signature: createSubfolder(parentId, { name }).
			let created;
			try {
				created = await folderApi.createSubfolder(root.id, { name: title });
			} catch (error) {
				throw new Error(t('folderCreateFailed', { title, message: error.message || error }));
			}
			if (!created || !created.id) {
				const afterCreate = await findChildFolder(root.id, title);
				if (!afterCreate) throw new Error(t('folderCreateFailedNoMsg', { title }));
				folderCache.set(key, afterCreate.id);
				return { id: afterCreate.id, created: true };
			}
			folderCache.set(key, created.id);
			return { id: created.id, created: true };
		})());
	}

	try {
		const result = await folderPending.get(key);
		return { id: result.id, created: isCreator ? result.created : false };
	} finally {
		if (isCreator) folderPending.delete(key);
	}
}

// Used by the manual scan: the set of folder IDs that are subfolders of
// "YouTube" (to skip already-sorted items).
async function collectYouTubeFolderIds() {
	const ids = new Set();
	const flat = await getAllFoldersFlat();
	const root = flat.find((f) => isRootFolderNamed(f, ROOT_TITLE));
	if (!root) return ids;
	ids.add(root.id);
	for (const child of root.children || []) ids.add(child.id);
	return ids;
}

// ---------------------------------------------------------------------------
// Processing a single Eagle item
// ---------------------------------------------------------------------------

// outcome: 'moved' | 'unavailable-moved' | 'unavailable-left' | 'not-video' | 'already'
async function processItem(item) {
	const finalUrl = await resolveFinalUrl(item.url);
	const videoId = extractVideoId(finalUrl) || extractVideoId(item.url);
	if (!videoId) return { outcome: 'not-video', folderCreated: false };

	let channel;
	if (videoCache.has(videoId)) {
		channel = videoCache.get(videoId);
	} else {
		channel = await fetchChannelName(videoId);
		videoCache.set(videoId, channel);
	}

	if (channel) {
		const { id, created } = await ensureChannelFolder(channel);
		item.folders = [id];
		if (state.addChannelTag) {
			const tags = new Set((item.tags || []).map((tag) => String(tag)));
			if (![...tags].some((tag) => tag.toLowerCase() === channel.toLowerCase())) {
				tags.add(channel);
				item.tags = [...tags];
			}
		}
		await item.save();
		return { outcome: 'moved', folderCreated: created, channel };
	}

	if (state.moveUnavailable) {
		const { id, created } = await ensureChannelFolder(unavailableTitle(), UNAVAILABLE_TITLES);
		item.folders = [id];
		await item.save();
		return { outcome: 'unavailable-moved', folderCreated: created, channel: null };
	}
	return { outcome: 'unavailable-left', folderCreated: false, channel: null };
}

// ---------------------------------------------------------------------------
// Manual sorting (whole library) + report
// ---------------------------------------------------------------------------

function getEagleFolderApi() {
	const api = getEagle();
	return api && api.folder && typeof api.folder.getAll === 'function' ? api.folder : null;
}

function getEagleItemApi() {
	const api = getEagle();
	return api && api.item && typeof api.item.get === 'function' ? api.item : null;
}

async function loadYouTubeItems() {
	if (!state.eagleReady) {
		// Reason: Eagle refuses calls before plugin-create.
		// We do not try at all — clear log line, zero "Uncaught (in promise)" errors.
		addLog(t('readBlockedBeforeCreate'));
		return [];
	}
	const itemApi = getEagleItemApi();
	if (!itemApi) {
		addLog(t('itemApiUnavailable'));
		return [];
	}
	const all = await itemApi.get();
	return (all || []).filter(
		(item) => item && typeof item.url === 'string' && isSupportedUrl(item.url)
	);
}

function itemLabel(item) {
	const name = (item && item.name) || (item && item.url) || t('unnamedItem');
	return String(name);
}

async function runSort() {
	if (state.isSorting || !state.ready) return;
	state.isSorting = true;
	state.sortCancelled = false;
	renderAll();

	const stats = {
		total: 0,
		processed: 0,
		moved: 0,
		unavailableMoved: 0,
		unavailableLeft: 0,
		skipped: 0,
		alreadySorted: 0,
		foldersCreated: 0,
		errors: 0,
		finishedAt: null
	};

	const finish = () => {
		stats.finishedAt = Date.now();
		state.lastReport = { ...stats };
		renderReport(state.lastReport);
	};

	try {
		addLog(t('scanningLibrary'));
		const candidates = await loadYouTubeItems();
		const insideIds = await collectYouTubeFolderIds();
		const youtubeFolderIds = new Set(insideIds);
		const todo = candidates.filter((item) => {
			const folders = item.folders || [];
			return !folders.some((fid) => youtubeFolderIds.has(fid));
		});
		stats.alreadySorted = candidates.length - todo.length;
		stats.total = todo.length;

		if (stats.total === 0) {
			addLog(t('noUnsortedLinks'));
		}

		for (let i = 0; i < todo.length; i++) {
			if (state.sortCancelled) {
				addLog(t('manualStop'));
				break;
			}
			const item = todo[i];
			renderProgress(i, stats.total, itemLabel(item));

			try {
				const { outcome, folderCreated } = await processItem(item);
				if (folderCreated) stats.foldersCreated++;
				if (outcome === 'moved') stats.moved++;
				else if (outcome === 'unavailable-moved') stats.unavailableMoved++;
				else if (outcome === 'unavailable-left') stats.unavailableLeft++;
				else stats.skipped++;
			} catch (error) {
				stats.errors++;
				addLog(t('errorAtItem', { name: itemLabel(item), message: error.message }));
			}

			stats.processed = i + 1;
			renderProgress(stats.processed, stats.total, itemLabel(item));
			if (i < todo.length - 1) await delay(REQUEST_DELAY_MS); // rate limiting
		}

		finish();
		const parts = [
			t('movedPart', { count: stats.moved }),
			t('foldersPart', { count: stats.foldersCreated })
		];
		if (stats.unavailableMoved) parts.push(t('unavailablePart', { count: stats.unavailableMoved }));
		if (stats.errors) parts.push(t('errorsPart', { count: stats.errors }));
		setStatus(parts.join(', ') + '.');
		addLog(t('sortFinishedLog', {
			moved: stats.moved,
			foldersCreated: stats.foldersCreated,
			unavailable: stats.unavailableMoved,
			errors: stats.errors
		}));
	} catch (error) {
		stats.errors++;
		addLog(t('sortFailed', { message: error.message }));
		setStatus(t('errorPrefix', { message: error.message }));
		finish();
	} finally {
		state.isSorting = false;
		renderAll();
	}
}

// ---------------------------------------------------------------------------
// Automatic mode: reaction to library changes + periodic check
// ---------------------------------------------------------------------------

// Fixes the baseline: all YouTube items present now are "already seen"
// for auto mode. Built from a scan on first start; loaded from
// localStorage between sessions. Sorting the old stock stays exclusively
// on the manual button — auto-sorting no longer blocks the window.
async function primeSeenBaseline(reason) {
	try {
		const candidates = await loadYouTubeItems();
		for (const item of candidates) {
			if (item && item.id) state.seenIds.add(String(item.id));
		}
		saveSeenIds();
		state.seenPrimed = true;
		addLog(t('autoReady', { reason, count: state.seenIds.size }));
	} catch (error) {
		console.warn('[Bookmark Sorter for YouTube] primeSeenBaseline:', error.message);
	}
}

async function runAutoCheck(reason) {
	if (state.isSorting || !state.ready || !state.autoSortEnabled) return;

	try {
		if (!state.seenPrimed) await primeSeenBaseline(t('firstCheck'));
		if (state.isSorting) return; // manual sorting started meanwhile

		const candidates = await loadYouTubeItems();
		const insideIds = await collectYouTubeFolderIds();
		const todo = candidates.filter((item) => {
			if (!item || !item.id) return false;
			const folders = item.folders || [];
			const alreadySorted = folders.some((fid) => insideIds.has(fid));
			return !alreadySorted && !state.seenIds.has(String(item.id));
		});
		if (todo.length === 0) {
			// Update the baseline with anything that appeared meanwhile (no sorting).
			for (const item of candidates) if (item && item.id) state.seenIds.add(String(item.id));
			saveSeenIds();
			return;
		}

		state.isSorting = true;
		state.sortCancelled = false;
		renderAll();
		addLog(t('autoSortingNew', { reason, count: todo.length }));

		let moved = 0;
		let foldersCreated = 0;
		for (let i = 0; i < todo.length; i++) {
			if (state.sortCancelled) {
				addLog(t('autoStopManual'));
				break;
			}
			const item = todo[i];
			renderProgress(i, todo.length, itemLabel(item));
			try {
				const { outcome, folderCreated, channel } = await processItem(item);
				if (folderCreated) foldersCreated++;
				if (outcome === 'moved') {
					moved++;
					addLog(t('autoSorted', { name: itemLabel(item), channel }) +
						(folderCreated ? t('newFolderSuffix') : ''));
				} else if (outcome === 'unavailable-moved') {
					moved++;
					addLog(t('autoSortedUnavailable', { name: itemLabel(item), title: unavailableTitle() }));
				}
			} catch (error) {
				addLog(t('autoSortFailedFor', { name: itemLabel(item), message: error.message }));
			}
			renderProgress(i + 1, todo.length, itemLabel(item));
			if (i < todo.length - 1) await delay(REQUEST_DELAY_MS);
		}

		setStatus(t('autoStatus', { moved, foldersCreated }));
	} catch (error) {
		console.warn('[Bookmark Sorter for YouTube] Auto-check:', error.message);
	} finally {
		// Everything seen in this check enters the baseline (sorted or not),
		// so items left unprocessed because of a stop do not restart by
		// themselves; sorting them stays available on the manual button.
		try {
			const after = await loadYouTubeItems();
			for (const item of after) if (item && item.id) state.seenIds.add(String(item.id));
			saveSeenIds();
		} catch { /* the baseline stays the in-memory one */ }
		state.isSorting = false;
		renderAll();
	}
}

function scheduleAutoCheck(reason) {
	if (autoScheduled) return;
	autoScheduled = setTimeout(() => {
		autoScheduled = null;
		runAutoCheck(reason).catch((error) =>
			console.warn('[Bookmark Sorter for YouTube]', error.message));
	}, AUTO_CHECK_DELAY_MS);
}

function startAutoFallback() {
	stopAutoFallback();
	if (!state.autoSortEnabled) return;
	autoTimer = setInterval(() => {
		runAutoCheck(t('periodicCheck')).catch((error) =>
			console.warn('[Bookmark Sorter for YouTube]', error.message));
	}, AUTO_FALLBACK_MS);
}

function stopAutoFallback() {
	if (autoTimer) {
		clearInterval(autoTimer);
		autoTimer = null;
	}
}

// ---------------------------------------------------------------------------
// Initialization: eagle.onPluginRun, UI event binding
// ---------------------------------------------------------------------------

function initUI() {
	cacheElements();
	loadSettings();
	loadSeenIds();
	applyLanguage();
	addLog(t('uiStarted'));

	els.sortBtn.addEventListener('click', () => {
		setStatus('');
		renderProgress(0, 0, '');
		addLog(t('manualSortStarted'));
		if (!state.eagleReady) {
			// No plugin-create yet: do NOT call the Eagle API.
			// A clear log line instead of the "only after plugin-create" error.
			addLog(t('waitingForCreateClick'));
			return;
		}
		if (!state.ready) activatePlugin(t('sortButtonClick'));
		runSort().catch((error) => {
			console.warn('[Bookmark Sorter for YouTube]', error);
			addLog(t('sortingError', { message: error.message }));
		});
	});

	if (els.languageSelect) {
		els.languageSelect.addEventListener('change', () => {
			state.language = els.languageSelect.value === 'ro' ? 'ro' : 'en';
			saveSettings();
			applyLanguage();
			addLog(t('languageChanged', { language: state.language === 'ro' ? 'Română' : 'English' }));
		});
	}

	els.autoSortToggle.addEventListener('change', () => {
		state.autoSortEnabled = els.autoSortToggle.checked;
		saveSettings();
		renderAll();
		if (state.autoSortEnabled) {
			startAutoFallback();
			addLog(t('autoOn'));
			scheduleAutoCheck(t('toggleEnabled'));
		} else {
			stopAutoFallback();
			if (autoScheduled) {
				clearTimeout(autoScheduled);
				autoScheduled = null;
			}
			addLog(t('autoOff'));
		}
	});

	els.moveUnavailableToggle.addEventListener('change', () => {
		state.moveUnavailable = els.moveUnavailableToggle.checked;
		saveSettings();
		addLog(state.moveUnavailable
			? t('unavailableOn', { title: unavailableTitle() })
			: t('unavailableOff'));
	});

	els.addChannelTagToggle.addEventListener('change', () => {
		state.addChannelTag = els.addChannelTagToggle.checked;
		saveSettings();
		addLog(state.addChannelTag ? t('channelTagOn') : t('channelTagOff'));
	});

	els.clearLogBtn.addEventListener('click', () => {
		els.logList.innerHTML = '';
	});

	if (els.stopBtn) {
		els.stopBtn.addEventListener('click', () => {
			state.sortCancelled = true;
			addLog(t('stopRequested'));
		});
	}

	renderAll();
}

let uiInitialized = false;
let bootDone = false;
let createHandlerRegistered = false;
let runHandlerRegistered = false;
let libraryHooked = false;

// Defensive access to the Eagle API: in some versions/windows the `eagle`
// global appears late or not at all — never assume it exists.
function getEagle() {
	try {
		return typeof eagle !== 'undefined' ? eagle : null;
	} catch {
		return null;
	}
}

function ensureUI() {
	if (uiInitialized) return true;
	try {
		initUI();
		uiInitialized = true;
		return true;
	} catch (error) {
		console.error('[Bookmark Sorter for YouTube] initUI:', error);
		return false;
	}
}

// Actual activation — callable ONLY after plugin-create (or from the mock
// for testing, where plugin-create is simulated). Idempotent.
function activatePlugin(source) {
	ensureUI();
	if (state.ready) return;
	if (!state.eagleReady) return; // the key guard against the official Eagle error
	state.ready = true;
	renderAll();
	addLog(t('pluginStarted', { source }));

	hookLibraryChanged();
	startAutoFallback();
	// On startup we do NOT sort the old stock automatically — we only fix
	// the baseline. Items added from now on get sorted by the checks
	// (eagle.onLibraryChanged / periodic). Stock sorting = the manual button.
	if (state.autoSortEnabled && !state.seenPrimed) {
		primeSeenBaseline(t('pluginStart')).catch((error) =>
			console.warn('[Bookmark Sorter for YouTube]', error.message));
	}
}

// Official plugin-create handler: from here on the Eagle API may be used.
function handlePluginCreate(pluginInfo) {
	state.eagleReady = true;
	ensureUI();
	renderAll();
	const name = pluginInfo && pluginInfo.manifest && pluginInfo.manifest.name
		? pluginInfo.manifest.name
		: 'Bookmark Sorter for YouTube';
	addLog(t('pluginCreateReceived', { name }));
	activatePlugin('plugin-create');
}

function handlePluginRun() {
	ensureUI();
	if (!state.eagleReady) {
		// plugin-run without plugin-create (window already exists/reused):
		// handlers were registered at boot; without create we have no
		// guarantee the API accepts calls — log and wait for create.
		addLog(t('pluginRunBeforeCreate'));
		return;
	}
	activatePlugin('plugin-run');
}

function hookLibraryChanged() {
	if (libraryHooked) return;
	const api = getEagle();
	if (!api) return;
	libraryHooked = true;
	try {
		if (typeof api.onLibraryChanged === 'function') {
			api.onLibraryChanged(() => scheduleAutoCheck(t('libraryChanged')));
			addLog(t('subscribedLibraryChanged'));
		} else if (api.library && typeof api.library.changed === 'function') {
			api.library.changed(() => scheduleAutoCheck(t('libraryChanged')));
			addLog(t('subscribedLibraryChangedFallback'));
		} else {
			addLog(t('noLibraryEvent'));
		}
	} catch (error) {
		console.warn('[Bookmark Sorter for YouTube] library hook:', error.message);
	}
}

// Registers the lifecycle handlers. Does NOT call eagle.item/eagle.folder —
// registering events is the correct move before plugin-create.
function registerLifecycleHandlers() {
	const api = getEagle();
	if (!api) return false;
	let registeredAny = false;

	if (typeof api.onPluginCreate === 'function' && !createHandlerRegistered) {
		try {
			api.onPluginCreate(handlePluginCreate);
			createHandlerRegistered = true;
			registeredAny = true;
			addLog(t('handlerRegistered', { name: 'eagle.onPluginCreate' }));
		} catch (error) {
			console.warn('[Bookmark Sorter for YouTube] onPluginCreate:', error.message);
		}
	}

	if (typeof api.onPluginRun === 'function' && !runHandlerRegistered) {
		try {
			api.onPluginRun(handlePluginRun);
			runHandlerRegistered = true;
			registeredAny = true;
			addLog(t('handlerRegistered', { name: 'eagle.onPluginRun' }));
		} catch (error) {
			console.warn('[Bookmark Sorter for YouTube] onPluginRun:', error.message);
		}
	}

	return registeredAny || createHandlerRegistered || runHandlerRegistered;
}

function boot() {
	if (bootDone) return;
	bootDone = true;

	// 1) The interface binds ITSELF (zero Eagle calls here).
	if (!ensureUI()) {
		try { addLog(t('bootErrorUi')); } catch { /* DOM unavailable */ }
	}

	window.__EYTBS_BOOTED__ = true;
	addLog(t('bootJsExecuted'));

	// 2) Lifecycle handlers are registered as soon as the global appears.
	//    The polling only CHECKS for the global's presence — it calls no
	//    eagle.item/eagle.folder member before plugin-create.
	registerLifecycleHandlers();

	let attempts = 0;
	const poll = setInterval(() => {
		attempts++;
		const api = getEagle();
		if (api) registerLifecycleHandlers();
		if ((api && createHandlerRegistered) || attempts >= 20) {
			clearInterval(poll);
			if (!api) {
				addLog(t('eagleGlobalMissing'));
			} else if (!createHandlerRegistered && typeof api.onPluginCreate !== 'function') {
				addLog(t('onPluginCreateMissing'));
			}
		}
	}, 200);

	// 3) Diagnostic (NOT activation): if plugin-create has not arrived in
	//    ~1.5 s, the log says so explicitly. The button does not call the
	//    API until create.
	setTimeout(() => {
		if (!state.eagleReady) {
			addLog(t('stillWaitingCreate'));
		}
	}, 1500);
}

// Internal/test compatibility: direct start when plugin-create does not
// exist (mock environment without events). Does NOT use the Eagle API.
function onPluginRun() {
	if (!state.eagleReady) {
		addLog(t('forcedStartNoCreate'));
		return;
	}
	activatePlugin(t('directCallTest'));
}

if (document.readyState === 'loading') {
	document.addEventListener('DOMContentLoaded', boot);
} else {
	boot();
}

// Any unexpected error becomes visible in the window log (not just console).
window.addEventListener('error', (event) => {
	try {
		addLog(t('errorPrefix', { message: event.message || t('unknownError') }));
	} catch { /* log unavailable */ }
});
window.addEventListener('unhandledrejection', (event) => {
	try {
		const reason = event.reason;
		addLog(t('errorPrefix', { message: reason && reason.message ? reason.message : String(reason) }));
	} catch { /* log unavailable */ }
});

// Export for the Node tests (tools/test_eagle_mock.js) — ignored in Eagle.
if (typeof module !== 'undefined' && module.exports) {
	module.exports = {
		extractVideoId,
		isSupportedUrl,
		sanitizeChannelName,
		processItem,
		ensureChannelFolder,
		runSort,
		runAutoCheck,
		t,
		applyLanguage,
		get state() { return state; }
	};
}
