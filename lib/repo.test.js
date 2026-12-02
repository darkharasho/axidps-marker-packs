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
