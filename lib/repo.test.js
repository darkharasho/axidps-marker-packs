const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const repo = require("./repo.js");
const {normalizeRepo, rowState, ALLOWED_HOSTS} = repo;

const sample = [
  {
    Name: "[- uL Vias -]", Description: "Routes.", AuthorName: "Ohnage", FileName: "uL-Vias.taco",
    Download: "https://github.com/Ohnage/uL-Vias/releases/latest/download/uL-Vias.taco",
    Info: "https://discord.gg/x", Categories: "General, Leveling", Version: "449305872", Size: 19.119888,
    LastUpdate: "2026-06-16T14:38:50", MapIds: [15, 17, 19],
    TotalDownloads: 0, AuthorUsername: "", DistinctDownloads: null, SomethingNew: {a: 1},
  },
  {Name: "No link", FileName: "nolink.taco", Version: "1", Size: 2, MapIds: [1]},
  {Name: "Hero's Map Completion", FileName: "hero.blish.pack.zip", Download: "https://www.Heinze.fr/taco/hero.zip"},
];

test("normalizes_repo_entries", () => {
  const packs = normalizeRepo(sample);
  assert.strictEqual(packs.length, 2);
  const [a, b] = packs;
  assert.deepStrictEqual(
    {id: a.id, name: a.name, author: a.author, sizeMb: a.sizeMb, maps: a.maps, version: a.version,
      download: a.download, host: a.host, info: a.info},
    {id: "ul-vias", name: "[- uL Vias -]", author: "Ohnage", sizeMb: 19.119888, maps: 3, version: "449305872",
      download: "https://github.com/Ohnage/uL-Vias/releases/latest/download/uL-Vias.taco", host: "github.com",
      info: "https://discord.gg/x"},
  );
  assert.strictEqual(a.SomethingNew, undefined);
  // missing fields are tolerated; the host is lower case; the id is a slug of FileName without its extension
  assert.deepStrictEqual(
    {id: b.id, name: b.name, author: b.author, sizeMb: b.sizeMb, maps: b.maps, version: b.version, host: b.host, info: b.info},
    {id: "hero-blish-pack", name: "Hero's Map Completion", author: "", sizeMb: null, maps: null, version: null,
      host: "www.heinze.fr", info: null},
  );
  // not a list, or junk entries: nothing, never a throw
  assert.deepStrictEqual(normalizeRepo(null), []);
  assert.deepStrictEqual(normalizeRepo({}), []);
  assert.deepStrictEqual(normalizeRepo([null, 3, "x", {Download: "not a url", FileName: "a.taco"}]), []);
  // ids are unique (the first wins) and never empty: a FileName with nothing usable falls back to Name
  const dup = normalizeRepo([
    {Name: "One", FileName: "same.taco", Download: "https://github.com/a/1.taco"},
    {Name: "Two", FileName: "same.taco", Download: "https://github.com/a/2.taco"},
    {Name: "Odd Name", FileName: "???.taco", Download: "https://github.com/a/3.taco"},
  ]);
  assert.deepStrictEqual(dup.map((p) => [p.id, p.name]), [["same", "One"], ["odd-name", "Odd Name"]]);
});

test("allowed_hosts_match_the_manifest", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "axidps-plugin.json"), "utf8"));
  assert.deepStrictEqual(ALLOWED_HOSTS, manifest.network);
});

test("unlisted_host_offers_import", () => {
  const [p] = normalizeRepo([{Name: "Far", FileName: "far.taco", Download: "https://packs.example.org/far.taco"}]);
  assert.deepStrictEqual(rowState(p, {packs: {}}, ALLOWED_HOSTS),
    {action: "import", badge: null, reason: "Hosted on packs.example.org; download it and use Import file"});
  // a listed host installs
  const [q] = normalizeRepo([{Name: "Near", FileName: "near.taco", Download: "https://GitHub.com/x/near.taco"}]);
  assert.deepStrictEqual(rowState(q, {}, ALLOWED_HOSTS), {action: "install", badge: null});
  // the allowed list is matched without regard to case, and may be a Set
  assert.strictEqual(rowState(p, {}, new Set(["PACKS.example.org"])).action, "install");
  // downloads are https only: a plain http link is tried as https (cap.blishhud.com serves both)
  const [h] = normalizeRepo([{Name: "Plain", FileName: "plain.zip", Download: "http://cap.blishhud.com/plain.zip"}]);
  assert.strictEqual(h.download, "https://cap.blishhud.com/plain.zip");
  assert.strictEqual(rowState(h, {}, ALLOWED_HOSTS).action, "install");
  // other schemes are dropped
  assert.deepStrictEqual(normalizeRepo([{Name: "F", FileName: "f.taco", Download: "ftp://github.com/f.taco"}]), []);
});

test("update_when_version_differs", () => {
  const [p] = normalizeRepo([sample[0]]);
  const inst = (version) => ({packs: {"ul-vias": {name: "uL Vias", version, source: "repo", installedAt: 1, file: "packs/ul-vias.taco"}}});
  assert.deepStrictEqual(rowState(p, inst("449305872"), ALLOWED_HOSTS), {action: "remove", badge: "Installed"});
  assert.deepStrictEqual(rowState(p, inst("1"), ALLOWED_HOSTS), {action: "update", badge: "Update"});
  // installed.json's `packs` works as well as the whole object
  assert.deepStrictEqual(rowState(p, inst("1").packs, ALLOWED_HOSTS), {action: "update", badge: "Update"});
  // a repo entry without a version never asks for an update
  const [n] = normalizeRepo([Object.assign({}, sample[0], {Version: null})]);
  assert.deepStrictEqual(rowState(n, inst("449305872"), ALLOWED_HOSTS), {action: "remove", badge: "Installed"});
  // an update from a host that isn't listed any more stays installed and says why
  const [far] = normalizeRepo([Object.assign({}, sample[0], {Download: "https://packs.example.org/v.taco"})]);
  const s = rowState(far, inst("1"), ALLOWED_HOSTS);
  assert.strictEqual(s.action, "remove");
  assert.strictEqual(s.badge, "Installed");
});

test("imported_pack_has_remove_only", () => {
  const installed = {packs: {"import-1": {name: "Imported pack 1", version: null, source: "import", installedAt: 1, file: "packs/import-1.taco"}}};
  const p = repo.installedPack("import-1", installed.packs["import-1"]);
  assert.deepStrictEqual(rowState(p, installed, ALLOWED_HOSTS), {action: "remove", badge: "Installed"});
  // even when a repo entry carries the same id, an imported pack is never offered an update
  const [same] = normalizeRepo([{Name: "Imp", FileName: "import-1.taco", Download: "https://github.com/x/i.taco", Version: "9"}]);
  assert.deepStrictEqual(rowState(same, installed, ALLOWED_HOSTS), {action: "remove", badge: "Installed"});
});

test("installed_json_keeps_other_packs", () => {
  const before = {packs: {a: {name: "A", version: "1", source: "repo", installedAt: 1, file: "packs/a.taco"}}, extra: 1};
  const [p] = normalizeRepo([sample[0]]);
  const after = repo.withInstalled(before, p, "repo", 5);
  assert.deepStrictEqual(after.packs.a, before.packs.a);
  assert.deepStrictEqual(after.packs["ul-vias"],
    {name: "[- uL Vias -]", version: "449305872", source: "repo", installedAt: 5, file: "packs/ul-vias.taco"});
  assert.strictEqual(after.extra, 1);
  assert.strictEqual(before.packs["ul-vias"], undefined); // the input is not changed
  const gone = repo.withoutInstalled(after, "a");
  assert.deepStrictEqual(Object.keys(gone.packs), ["ul-vias"]);
  assert.ok(after.packs.a);
  // a missing or broken installed.json starts empty
  assert.deepStrictEqual(Object.keys(repo.withInstalled(null, p, "repo", 5).packs), ["ul-vias"]);
  assert.deepStrictEqual(repo.withoutInstalled("junk", "a"), {packs: {}});
  // a rename keeps the rest of the entry
  const named = repo.withName(after, "ul-vias", "Vias");
  assert.strictEqual(named.packs["ul-vias"].name, "Vias");
  assert.strictEqual(named.packs["ul-vias"].version, "449305872");
  assert.strictEqual(repo.withName(after, "nope", "X").packs.nope, undefined);
});

test("next_import_number_skips_used", () => {
  assert.strictEqual(repo.nextImportN({}, []), 1);
  assert.strictEqual(repo.nextImportN({packs: {"import-1": {}, "import-3": {}}}, ["import-2.taco"]), 4);
  assert.strictEqual(repo.nextImportN({"import-1": {}}, ["IMPORT-2.TACO", "x.taco"]), 3);
});

test("imported_pack_named_from_its_top_category", () => {
  const cats = [
    {path: "sep", display: "Guides", parent: null, separator: true},
    {path: "tw", display: "Tekkit's Workshop", parent: null, separator: false},
    {path: "tw.a", display: "A", parent: "tw", separator: false},
  ];
  assert.strictEqual(repo.importName(cats, "Imported pack 2"), "Tekkit's Workshop");
  assert.strictEqual(repo.importName([cats[0]], "Imported pack 2"), "Imported pack 2");
  assert.strictEqual(repo.importName(null, "Imported pack 2"), "Imported pack 2");
  assert.strictEqual(repo.importName([{path: "x", display: "  ", parent: null}], "F"), "F");
  // a pack to rename: imported, still on its placeholder name, and indexed since
  assert.strictEqual(repo.needsName({name: "Imported pack 2", source: "import"}, 2), true);
  assert.strictEqual(repo.needsName({name: "Imported pack 2", source: "import"}, null), false);
  assert.strictEqual(repo.needsName({name: "Tekkit", source: "import"}, 2), false);
  assert.strictEqual(repo.needsName({name: "Imported pack 2", source: "repo"}, 2), false);
});

test("download_errors_read_plainly", () => {
  assert.strictEqual(repo.downloadError("not allowed: cdn.example.com"),
    "Redirects to cdn.example.com; download it and use Import file");
  assert.match(repo.downloadError("too many redirects"), /use Import file$/);
  assert.match(repo.downloadError("https only"), /use Import file$/);
  assert.strictEqual(repo.downloadError("HTTP 404"), "Download failed: HTTP 404");
  assert.strictEqual(repo.downloadError("over quota"), "Not enough room: plugins keep at most 1 GB");
  assert.strictEqual(repo.downloadError(undefined), "Download failed");
});

test("meta_line_reads_author_size_maps_version", () => {
  const [a] = normalizeRepo([Object.assign({}, sample[0], {Version: "2026.11.28"})]);
  assert.strictEqual(repo.metaLine(a), "Ohnage · 19 MB · 3 maps · v2026.11.28");
  // an opaque version (a long number or a link) gives way to the update date
  const [b] = normalizeRepo([sample[0]]);
  assert.strictEqual(repo.metaLine(b), "Ohnage · 19 MB · 3 maps · 2026-06-16");
  assert.strictEqual(repo.metaLine({author: "", sizeMb: 0.63, maps: 1, version: null}), "0.6 MB · 1 map");
  assert.strictEqual(repo.metaLine({author: "X", sizeMb: null, maps: null, version: "v1.2"}), "X · v1.2");
  assert.strictEqual(repo.metaLine({}), "");
});

test("tab_rows_list_the_repository_or_the_installed", () => {
  const packs = normalizeRepo([sample[0], sample[2]]);
  const installed = {packs: {
    "ul-vias": {name: "uL Vias", version: "1", source: "repo", installedAt: 1, file: "packs/ul-vias.taco"},
    "import-1": {name: "Zed", version: null, source: "import", installedAt: 2, file: "packs/import-1.taco"},
    "gone-from-repo": {name: "Alpha", version: "3", source: "repo", installedAt: 3, file: "packs/gone-from-repo.taco"},
  }};
  const r = repo.tabRows("repo", packs, installed, ALLOWED_HOSTS);
  assert.deepStrictEqual(r.map((x) => [x.pack.id, x.state.action]), [["ul-vias", "update"], ["hero-blish-pack", "install"]]);
  const i = repo.tabRows("installed", packs, installed, ALLOWED_HOSTS);
  // by name; a repo pack carries the repo's details, the others what installed.json knows
  assert.deepStrictEqual(i.map((x) => [x.pack.id, x.state.action]),
    [["gone-from-repo", "remove"], ["ul-vias", "update"], ["import-1", "remove"]]);
  assert.strictEqual(i[1].pack.author, "Ohnage");
  assert.strictEqual(i[2].pack.name, "Zed");
  assert.strictEqual(repo.installedCount(installed), 3);
  assert.strictEqual(repo.installedCount(null), 0);
});

// ---- search and sort ----

const listed = [
  {Name: "Lady Elyssa's Guides", AuthorName: "Lady Elyssa", FileName: "le.taco", Download: "https://github.com/le/le.taco",
    Description: "Chest runs, festivals and gathering.", Categories: "Festivals, Jumping Puzzles , Gathering,",
    TotalDownloads: 1549, DistinctDownloads: null, LastUpdate: "2026-09-21T20:19:19"},
  {Name: "Tekkit's All-In-One", AuthorName: "Tekkit", FileName: "tw.taco", Download: "https://github.com/tw/tw.taco",
    Description: "Jack-of-all-trades.", Categories: "Festivals, Achievements", TotalDownloads: 589,
    LastUpdate: "2026-09-29T14:30:16.9578592Z"},
  {Name: "aardvark Routes", AuthorName: "Zed", FileName: "aa.taco", Download: "https://github.com/aa/aa.taco",
    Categories: "Farming", TotalDownloads: 0, LastUpdate: "2026-10-30T08:00:00"},
  {Name: "Beetle Racing", AuthorName: "Bee", FileName: "bee.taco", Download: "https://github.com/b/bee.taco",
    Categories: "Beetle Racing, farming", TotalDownloads: null, LastUpdate: null},
  {Name: "Moar Loot", AuthorName: "Moar", FileName: "ml.taco", Download: "https://github.com/m/ml.taco",
    TotalDownloads: 589, LastUpdate: "junk"},
];

test("normalizes_description_categories_and_downloads", () => {
  const [le, tw, aa, bee, ml] = normalizeRepo(listed);
  assert.strictEqual(le.description, "Chest runs, festivals and gathering.");
  assert.deepStrictEqual(le.categories, ["Festivals", "Jumping Puzzles", "Gathering"]);
  assert.strictEqual(le.downloads, 1549);
  assert.strictEqual(le.updatedAt, Date.parse("2026-09-21T20:19:19"));
  assert.strictEqual(tw.updatedAt, Date.parse("2026-09-29T14:30:16.9578592Z"));
  assert.strictEqual(aa.downloads, 0);
  assert.strictEqual(aa.description, "");
  assert.deepStrictEqual(bee.categories, ["Beetle Racing", "farming"]);
  assert.strictEqual(bee.downloads, null);
  assert.strictEqual(bee.updatedAt, null);
  assert.deepStrictEqual(ml.categories, []);
  assert.strictEqual(ml.updatedAt, null);
  // odd values: a numeric string counts, junk doesn't; categories that aren't a string are none
  const [odd] = normalizeRepo([{Name: "O", FileName: "o.taco", Download: "https://github.com/o.taco",
    TotalDownloads: "12", Categories: ["x"], Description: 5}]);
  assert.strictEqual(odd.downloads, 12);
  assert.deepStrictEqual(odd.categories, []);
  assert.strictEqual(odd.description, "");
  const [neg] = normalizeRepo([{Name: "N", FileName: "n.taco", Download: "https://github.com/n.taco", TotalDownloads: -3}]);
  assert.strictEqual(neg.downloads, null);
  // a pack known only from installed.json has the same fields, empty
  const ip = repo.installedPack("import-1", {name: "Imp"});
  assert.deepStrictEqual([ip.description, ip.categories, ip.downloads, ip.updatedAt], ["", [], null, null]);
});

test("search_matches_name_author_description_and_categories", () => {
  const packs = normalizeRepo(listed);
  const ids = (q) => packs.filter((p) => repo.matchesQuery(p, q)).map((p) => p.id);
  assert.deepStrictEqual(ids(""), ["le", "tw", "aa", "bee", "ml"]);
  assert.deepStrictEqual(ids("   "), ["le", "tw", "aa", "bee", "ml"]);
  assert.deepStrictEqual(ids("TEKKIT"), ["tw"]);                 // name, any case
  assert.deepStrictEqual(ids("elyssa"), ["le"]);                 // author
  assert.deepStrictEqual(ids("chest"), ["le"]);                  // description
  assert.deepStrictEqual(ids("jumping puzzles"), ["le"]);        // a category, every word
  assert.deepStrictEqual(ids("farming"), ["aa", "bee"]);
  assert.deepStrictEqual(ids("festivals tekkit"), ["tw"]);      // every word, anywhere
  assert.deepStrictEqual(ids("zzz"), []);
  assert.strictEqual(repo.matchesQuery(null, "x"), false);
  assert.strictEqual(repo.matchesQuery({name: "A"}, null), true);
});

test("sorts_by_downloads_update_or_name", () => {
  const packs = normalizeRepo(listed);
  const order = (s) => repo.sortPacks(packs, s).map((p) => p.id);
  // most downloaded; a tie and missing counts fall back to the name
  assert.deepStrictEqual(order("downloads"), ["le", "ml", "tw", "aa", "bee"]);
  // newest first; no date last, by name
  assert.deepStrictEqual(order("updated"), ["aa", "tw", "le", "bee", "ml"]);
  // by name, without regard to case
  assert.deepStrictEqual(order("name"), ["aa", "bee", "le", "ml", "tw"]);
  // an unknown sort is the default, and the input isn't changed
  assert.deepStrictEqual(order("nope"), order("downloads"));
  assert.deepStrictEqual(packs.map((p) => p.id), ["le", "tw", "aa", "bee", "ml"]);
  assert.strictEqual(repo.normalizeSort("updated"), "updated");
  assert.strictEqual(repo.normalizeSort(undefined), "downloads");
  assert.deepStrictEqual(repo.SORTS.map((s) => s.id), ["downloads", "updated", "name"]);
});

test("download_count_reads_short", () => {
  assert.strictEqual(repo.downloadsText(1549), "1.5k downloads");
  assert.strictEqual(repo.downloadsText(1000), "1k downloads");
  assert.strictEqual(repo.downloadsText(999), "999 downloads");
  assert.strictEqual(repo.downloadsText(1), "1 download");
  assert.strictEqual(repo.downloadsText(15400), "15k downloads");
  assert.strictEqual(repo.downloadsText(1250000), "1.3M downloads");
  assert.strictEqual(repo.downloadsText(0), "");
  assert.strictEqual(repo.downloadsText(null), "");
  // in the meta line after the author, only when there are some
  const [le, , aa] = normalizeRepo(listed);
  assert.strictEqual(repo.metaLine(le), "Lady Elyssa · 1.5k downloads · 2026-09-21");
  assert.strictEqual(repo.metaLine(aa), "Zed · 2026-10-30");
});

test("tab_rows_search_and_sort", () => {
  const packs = normalizeRepo(listed);
  const installed = {packs: {
    tw: {name: "Tekkit's All-In-One", version: null, source: "repo"},
    "import-1": {name: "Festival Extras", version: null, source: "import"},
  }};
  const ids = (rows) => rows.map((r) => r.pack.id);
  // the repository: sorted as asked (the default is most downloaded), then searched
  assert.deepStrictEqual(ids(repo.tabRows("repo", packs, installed, ALLOWED_HOSTS, {})), ["le", "ml", "tw", "aa", "bee"]);
  assert.deepStrictEqual(ids(repo.tabRows("repo", packs, installed, ALLOWED_HOSTS, {sort: "name", query: "fest"})), ["le", "tw"]);
  // installed: always by name, searched too (an import by its name, a repo pack by its details)
  assert.deepStrictEqual(ids(repo.tabRows("installed", packs, installed, ALLOWED_HOSTS, {sort: "downloads"})), ["import-1", "tw"]);
  assert.deepStrictEqual(ids(repo.tabRows("installed", packs, installed, ALLOWED_HOSTS, {query: "achievements"})), ["tw"]);
  assert.deepStrictEqual(ids(repo.tabRows("installed", packs, installed, ALLOWED_HOSTS, {query: "festival"})), ["import-1", "tw"]);
});

test("top_categories_for_quick_filters", () => {
  const packs = normalizeRepo(listed);
  // at least two packs each, most first, then by name; spelled as most packs spell it
  assert.deepStrictEqual(repo.topCategories(packs, 8), ["Farming", "Festivals"]);
  assert.deepStrictEqual(repo.topCategories(packs, 1), ["Farming"]);
  assert.deepStrictEqual(repo.topCategories(null, 3), []);
});
