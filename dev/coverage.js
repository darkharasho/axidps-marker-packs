// Dev only: how many markers get a kind from their names, over a folder of pack zips.
// Usage: node dev/coverage.js <dir of pack zips> [--sample N]
// The zips are untrusted: they are only listed and read (unzip -p), never executed.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const {parseXml} = require("../lib/xml.js");
const {readPack} = require("../lib/pack.js");
const kinds = require("../lib/kinds.js");

function zipEntries(zip) {
  const names = execFileSync("unzip", ["-Z1", zip], {encoding: "utf8", maxBuffer: 1 << 26}).split("\n").filter(Boolean);
  const docs = [];
  for (const n of names) {
    if (!/\.xml$/i.test(n)) continue;
    try {
      docs.push(parseXml(execFileSync("unzip", ["-p", zip, n], {encoding: "utf8", maxBuffer: 1 << 28})));
    } catch (e) { /* unreadable entry */ }
  }
  return docs;
}

function main(dir, sampleN) {
  const count = {};
  const matches = [];
  let total = 0, byFile = 0, byCat = 0, trails = 0, modes = 0;
  for (const f of fs.readdirSync(dir).sort()) {
    if (!/\.zip$/i.test(f)) continue;
    let pack;
    try { pack = readPack(zipEntries(path.join(dir, f))); } catch (e) { continue; }
    const catName = (p) => (p && pack.cats.get(p) ? pack.cats.get(p).name : "");
    for (const m of pack.pois) {
      total++;
      const c = pack.cats.get(m.cat);
      const file = m.attrs.iconfile || "";
      const leaf = c ? c.name : "";
      const parent = c ? catName(c.parent) : "";
      const kf = kinds.kindOf({file});
      const k = kf || kinds.kindOf({file, leaf, parent});
      const src = kf ? "file" : k ? "category" : "";
      if (src === "file") byFile++; else if (src === "category") byCat++;
      const key = k || "(unrecognised)";
      count[key] = (count[key] || 0) + 1;
      if (k) matches.push({pack: f, kind: k, src, file, leaf, parent});
    }
    for (const t of pack.trails) {
      trails++;
      const c = pack.cats.get(t.cat);
      if (kinds.trailMode({texture: t.attrs.texture, leaf: c ? c.name : "", parent: c ? catName(c.parent) : ""})) modes++;
    }
  }
  const pct = (n) => (total ? (100 * n / total).toFixed(1) : "0.0") + "%";
  console.log(`markers ${total}: by file ${byFile} (${pct(byFile)}), by category ${byCat} (${pct(byCat)}), unrecognised ${total - byFile - byCat} (${pct(total - byFile - byCat)})`);
  for (const [k, n] of Object.entries(count).sort((a, b) => b[1] - a[1])) console.log(`${k.padEnd(14)} ${String(n).padStart(7)} ${pct(n)}`);
  console.log(`trails ${trails}: with a travel mode ${modes}`);
  if (sampleN) {
    let seed = Number(process.env.SEED) || 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const seen = new Set(), picks = [];
    const uniq = matches.filter((m) => { const s = [m.kind, m.file || m.leaf].join("|"); if (seen.has(s)) return false; seen.add(s); return true; });
    while (picks.length < Math.min(sampleN, uniq.length)) picks.push(uniq.splice(Math.floor(rnd() * uniq.length), 1)[0]);
    console.log(`\nsample of ${picks.length} distinct matches (kind | src | file | leaf | parent):`);
    for (const m of picks) console.log([m.kind, m.src, m.file, m.leaf, m.parent].join(" | "));
  }
}

const args = process.argv.slice(2);
const si = args.indexOf("--sample");
const sample = si >= 0 ? Number(args.splice(si, 2)[1]) : 0;
if (!args[0]) { console.error("usage: node dev/coverage.js <dir of pack zips> [--sample N]"); process.exit(2); }
main(args[0], sample);
