'use strict';
/* Test end-to-end al pluginului cu un mock al API-ului Eagle (Node, fără
 * aplicația Eagle). Simulează: eagle.item.get(), eagle.folder.*,
 * item.save() și fetch-ul către oEmbed (mapează videoId -> canal).
 *
 * Rulare:  node tools/test_eagle_mock.js
 * De obicei nu ai nevoie de el — extensia rulează în Eagle. Servește ca
 * verificare de regresie a logicii pure + a fluxului de foldere/tag-uri. */
const fs = require('fs');
const path = require('path');

let failures = 0;
function check(label, actual, expected) {
	const ok = JSON.stringify(actual) === JSON.stringify(expected);
	if (!ok) failures++;
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  ->  ${JSON.stringify(actual)}` +
		(ok ? '' : `  (așteptat ${JSON.stringify(expected)})`));
}
function checkTrue(label, cond) {
	console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
	if (!cond) failures++;
}

// ---------------------------------------------------------------------------
// Mock fetch: oEmbed + rezolvare shortlink-uri
// ---------------------------------------------------------------------------

const OEMBED_BY_ID = {
	dQw4w9WgXcQ: { author_name: 'Rick Astley', title: 'Never Gonna Give You Up' },
	abcdefghijk: { author_name: 'Mkbutter: The / Best?', title: 'x' },
	ZZZZYYYYXXX: null // clip șters/privat -> 404
};
let oembedCalls = 0;

global.fetch = async (url) => {
	const u = String(url);
	if (u.includes('bit.ly/rick')) {
		return { ok: true, status: 200, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', body: null, json: async () => ({}) };
	}
	if (u.includes('/oembed')) {
		oembedCalls++;
		const target = new URL(u).searchParams.get('url') || '';
		const id = new URL(target).searchParams.get('v');
		const data = OEMBED_BY_ID[id];
		if (!data) return { ok: false, status: 404, url: u, body: null, json: async () => ({}) };
		return { ok: true, status: 200, url: u, body: null, json: async () => data };
	}
	return { ok: false, status: 404, url: u, body: null, json: async () => ({}) };
};

// ---------------------------------------------------------------------------
// Mock Eagle: foldere + elemente (item.save() scrie înapoi în "bibliotecă")
// ---------------------------------------------------------------------------

let folderSeq = 0;
const library = { folders: [], items: [] };
function makeFolder(name, parent) {
	const folder = {
		id: `folder-${++folderSeq}`,
		name,
		parent: parent ? parent.id : null,
		children: [],
		get childrenIds() { return this.children.map((c) => c.id); }
	};
	if (parent) parent.children.push(folder);
	else library.folders.push(folder);
	return folder;
}
function flatFolders() {
	const flat = [];
	const walk = (list) => list.forEach((f) => { flat.push(f); walk(f.children); });
	walk(library.folders);
	return flat;
}

// Folder pre-existent "YouTube" cu un subfolder "Rick Astley" (test dedup).
const preRoot = makeFolder('YouTube', null);
const preRick = makeFolder('Rick Astley', preRoot);

let capturedRunHandler = null;
let capturedCreateHandler = null;
let capturedLibraryChangedHandler = null;
let apiCallsBeforeCreate = 0;
let createFired = false;
function guardApiCall() {
	if (!createFired) apiCallsBeforeCreate++;
}
global.eagle = {
	onPluginCreate: (fn) => { capturedCreateHandler = fn; },
	onPluginRun: (fn) => { capturedRunHandler = fn; },
	onLibraryChanged: (fn) => { capturedLibraryChangedHandler = fn; },
	library: { changed: () => {} },
	folder: {
		getAll: () => { guardApiCall(); return library.folders; },
		// Semnătura oficială Eagle: create({ name }). Un șir simplu trebuie
		// respins, ca regresia raportată („Eagle nu a putut crea folderul
		// YouTube" la fiecare element) să nu poată reapare nevăzută.
		create: async (options) => {
			guardApiCall();
			if (!options || typeof options !== 'object' || typeof options.name !== 'string') {
				throw new Error('eagle.folder.create cere un obiect { name }');
			}
			return makeFolder(options.name, null);
		},
		createSubfolder: async (parentId, options) => {
			guardApiCall();
			if (!options || typeof options !== 'object' || typeof options.name !== 'string') {
				throw new Error('eagle.folder.createSubfolder cere (parentId, { name })');
			}
			const parent = flatFolders().find((f) => f.id === parentId);
			if (!parent) throw new Error('părinte inexistent');
			return makeFolder(options.name, parent);
		}
	},
	item: {
		get: async () => { guardApiCall(); return library.items; },
		getSelected: async () => { guardApiCall(); return []; }
	}
};

function makeItem(id, fields) {
	const item = {
		id,
		name: fields.name || id,
		url: fields.url,
		folders: fields.folders || [],
		tags: fields.tags || [],
		save: async function () {
			const stored = library.items.find((i) => i.id === this.id);
			if (stored && stored !== this) {
				stored.folders = [...this.folders];
				stored.tags = [...this.tags];
			}
			return this;
		}
	};
	library.items.push(item);
	return item;
}

// Bibliotecă de test: mix de URL-uri.
makeItem('i1', { name: 'Rick Astley - Never Gonna Give You Up', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
makeItem('i2', { name: 'același clip via youtu.be', url: 'https://youtu.be/dQw4w9WgXcQ?si=xyz' });
makeItem('i3', { name: 'Shorts Rick', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' });
makeItem('i4', { name: 'clip prin bit.ly', url: 'https://bit.ly/rick-xyz' });
makeItem('i5', { name: 'canal cu caractere speciale', url: 'https://m.youtube.com/watch?v=abcdefghijk' });
makeItem('i6', { name: 'clip șters', url: 'https://www.youtube.com/watch?v=ZZZZYYYYXXX' });
makeItem('i7', { name: 'deja sortat', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', folders: [preRick.id] });
makeItem('i8', { name: 'nu e YouTube', url: 'https://example.com/article' });
makeItem('i9', { name: 'pagină de canal', url: 'https://www.youtube.com/@RickAstley' });

// ---------------------------------------------------------------------------
// DOM minim pentru js/app.js (întreaga fereastră rulează în browser în Eagle;
// aici emulăm doar API-ul de care are nevoie codul la încărcare)
// ---------------------------------------------------------------------------

global.localStorage = { _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = v; } };
global.window = { addEventListener: () => {} };
global.document = {
	readyState: 'complete',
	getElementById: () => fakeEl(),
	querySelector: () => fakeEl(),
	createElement: () => fakeEl(),
	addEventListener: () => {}
};
function fakeEl() {
	return {
		children: [],
		style: {},
		classList: { add() {}, remove() {} },
		setAttribute() {},
		addEventListener() {},
		appendChild() {},
		prepend() {},
		remove() {},
		get lastChild() { return null; },
		set innerHTML(_v) {},
		textContent: '',
		checked: true,
		disabled: false,
		hidden: false
	};
}

// ---------------------------------------------------------------------------
// Rulează pluginul
// ---------------------------------------------------------------------------

(async () => {
	const appPath = path.join(__dirname, '..', 'js', 'app.js');
	const src = fs.readFileSync(appPath, 'utf8');
	// app.js își exportă funcțiile prin module.exports la final (Node only).
	eval(src);
	const api = module.exports;
	checkTrue('api.exportat', Boolean(api && api.processItem && api.runSort));
	checkTrue('boot: handler înregistrat prin eagle.onPluginCreate', typeof capturedCreateHandler === 'function');
	checkTrue('boot: handler înregistrat prin eagle.onPluginRun', typeof capturedRunHandler === 'function');
	checkTrue('boot: marcajul __EYTBS_BOOTED__ este setat de boot()', window.__EYTBS_BOOTED__ === true);

	// Flux oficial Eagle: înainte de plugin-create NU se face niciun apel API
	// (Eagle răspunde cu „This method can only be used after the
	// `plugin-create` event is triggered"). Polling-ul intern verifică doar
	// prezența globalului; UI-ul pornește, dar ready rămâne false.
	await new Promise((r) => setTimeout(r, 700));
	checkTrue('înainte de plugin-create: ready=false și eagleReady=false',
		api.state.ready === false && api.state.eagleReady === false);
	check('apeluri eagle.item/eagle.folder ÎNAINTE de plugin-create', apiCallsBeforeCreate, 0);
	checkTrue('înainte de plugin-create: abonarea libraryChanged nu a fost făcută încă',
		capturedLibraryChangedHandler === null);

	// Simulează ordinea oficială Eagle: plugin.create -> plugin.run.
	// După create, API-ul devine utilizabil; run-ul trebuie să fie idempotent.
	createFired = true;
	if (typeof capturedCreateHandler === 'function') {
		capturedCreateHandler({ manifest: { name: 'Bookmark Sorter for YouTube' }, path: '' });
	}
	checkTrue('după plugin-create: eagleReady=true și ready=true',
		api.state.eagleReady === true && api.state.ready === true);
	checkTrue('după plugin-create: abonat la eagle.onLibraryChanged',
		typeof capturedLibraryChangedHandler === 'function');
	if (typeof capturedRunHandler === 'function') capturedRunHandler();
	checkTrue('după lansare Eagle: rămâne gata, fără dublu-init', api.state.ready === true && window.__EYTBS_BOOTED__ === true);
	check('apeluri API înainte de create (final, după run)', apiCallsBeforeCreate, 0);

	// 1) Funcții pure
	check('extractVideoId shorts', api.extractVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
	check('extractVideoId canal -> null', api.extractVideoId('https://www.youtube.com/@RickAstley'), null);
	check('sanitize canal', api.sanitizeChannelName('Mkbutter: The / Best?'), 'Mkbutter The Best');
	check('isSupportedUrl bit.ly', api.isSupportedUrl('https://bit.ly/rick-xyz'), true);
	check('isSupportedUrl example.com', api.isSupportedUrl('https://example.com/x'), false);

	// 2) Sortare completă (manual) — fără cache de video (fresh)
	api.state.ready = true;
	api.state.eagleReady = true;
	await api.runSort();
	const report = api.state.lastReport;
	console.log('--- raport sortare ---');
	console.log(JSON.stringify(report, null, 2));

	check('mutate (i1,i2,i3,i4,i5)', report.moved, 5);
	check('indisponibile mutate (i6)', report.unavailableMoved, 1);
	check('foldere noi create (canal special + Unavailable)', report.foldersCreated, 2);
	check('deja sortate sărite (i7)', report.alreadySorted, 1);
	check('erori', report.errors, 0);
	check('apeluri oEmbed distincte (dQw4w9WgXcQ, abcdefghijk, ZZZZYYYYXXX)', oembedCalls, 3);

	// 3) Structura de foldere în mock
	const names = flatFolders().map((f) => f.name);
	check('foldere în bibliotecă', names.sort(), ['Mkbutter The Best', 'Rick Astley', 'Unavailable', 'YouTube']);
	const root = flatFolders().find((f) => f.name === 'YouTube');
	check('subfoldere YouTube', (root.children || []).map((c) => c.name).sort(),
		['Mkbutter The Best', 'Rick Astley', 'Unavailable']);
	checkTrue('folderul Rick Astley pre-existent reutilizat (fără duplicat)',
		library.folders[0].children.filter((c) => c.name === 'Rick Astley').length === 1 &&
		library.folders[0].children.find((c) => c.name === 'Rick Astley').id === preRick.id);

	// 4) Mutări + tag-uri pe elemente
	const byId = (id) => library.items.find((i) => i.id === id);
	checkTrue('i1 mutat în folderul Rick Astley', byId('i1').folders.includes(preRick.id));
	checkTrue('i1 are tag-ul cu numele canalului', byId('i1').tags.includes('Rick Astley'));
	checkTrue('i4 (bit.ly) mutat în folderul Rick Astley', byId('i4').folders.includes(preRick.id));
	checkTrue('i5 mutat în folderul cu nume sanitizat',
		byId('i5').folders.length === 1 &&
		flatFolders().find((f) => f.id === byId('i5').folders[0]).name === 'Mkbutter The Best');
	checkTrue('i6 mutat în Unavailable',
		flatFolders().find((f) => f.id === byId('i6').folders[0]).name === 'Unavailable');
	checkTrue('i8 (non-YouTube) neatins', JSON.stringify(byId('i8').folders) === '[]');
	checkTrue('i9 (pagină canal) neatins', JSON.stringify(byId('i9').folders) === '[]');

	// 5) A doua rulare manuală: totul deja sortat, zero mutări noi, zero foldere noi
	await api.runSort();
	const r2 = api.state.lastReport;
	check('rulare 2: mutate', r2.moved, 0);
	check('rulare 2: foldere noi', r2.foldersCreated, 0);
	check('rulare 2: deja sortate', r2.alreadySorted, 7);

	// 6) Mod automat DOAR pentru elemente noi (regresia „înțepenit la pornire"):
	//    stocul vechi nesortat NU trebuie procesat de verificare.
	const backlog = makeItem('i10', { name: 'stoc vechi nesortat', url: 'https://youtu.be/dQw4w9WgXcQ' });
	api.state.seenPrimed = false;
	api.state.seenIds.clear();
	api.state.seenIds.add(backlog.id); // elementul exista deja înainte de verificare
	await api.runAutoCheck('test baseline');
	checkTrue('auto1: stocul cunoscut NU este procesat automat la pornire',
		JSON.stringify(byId('i10').folders) === '[]');
	checkTrue('auto1: backlog-ul intră în baseline', api.state.seenIds.has(backlog.id));

	const fresh = makeItem('i11', { name: 'clip nou salvat', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' });
	await api.runAutoCheck('test element nou');
	checkTrue('auto2: elementul NOU este auto-sortat în folderul canalului',
		byId('i11').folders.includes(preRick.id));
	checkTrue('auto2: elementul nou primește tag-ul canalului',
		byId('i11').tags.includes('Rick Astley'));

	// 7) Anulare: butonul „Oprește” oprește sortarea manuală între elemente.
	const stop1 = makeItem('i12', { name: 'de oprit 1', url: 'https://youtu.be/dQw4w9WgXcQ' });
	const stop2 = makeItem('i13', { name: 'de oprit 2', url: 'https://youtu.be/dQw4w9WgXcQ' });
	const origSave = stop1.save;
	stop1.save = async function () {
		const r = await origSave.call(this);
		api.state.sortCancelled = true; // simulează click pe „Oprește sortarea"
		return r;
	};
	await api.runSort();
	const r3 = api.state.lastReport;
	checkTrue('anulare: primul element a fost mutat înainte de oprire',
		byId('i12').folders.includes(preRick.id));
	checkTrue('anulare: al doilea NU a fost mutat (sortarea s-a oprit)',
		JSON.stringify(byId('i13').folders) === '[]');
	checkTrue('anulare: raportul reflectă procesarea parțială', r3.processed >= 1 && r3.errors === 0);

	console.log(failures === 0 ? '\nToate testele au trecut.' : `\n${failures} test(e) eșuat(e).`);
	process.exit(failures === 0 ? 0 : 1);
})().catch((error) => {
	console.error('Eroare fatală în test:', error);
	process.exit(1);
});
