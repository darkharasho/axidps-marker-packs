const test = require("node:test");
const assert = require("node:assert");
const {parseXml} = require("./xml.js");

test("parses_bom_amp_and_case", () => {
  const text = "﻿<?xml version=\"1.0\"?><OverlayData><MarkerCategory Name=\"A &amp; B\" IconFile=\"x.png\"><markercategory name=\"c\"/></MarkerCategory><!-- c --><POIs><POI type=\"a.c\" xpos=\"1\" GUID=\"q&r\"/></POIs></OverlayData>";
  const root = parseXml(text);
  assert.strictEqual(root.name, "#root");
  const od = root.children[0];
  assert.strictEqual(od.name, "overlaydata");
  const cat = od.children[0];
  assert.strictEqual(cat.name, "markercategory");
  assert.deepStrictEqual(cat.attrs, {name: "A & B", iconfile: "x.png"});
  assert.strictEqual(cat.children[0].name, "markercategory");
  assert.strictEqual(cat.children[0].attrs.name, "c");
  const poi = od.children[1].children[0];
  assert.strictEqual(poi.name, "poi");
  assert.strictEqual(poi.attrs.guid, "q&r");
  assert.strictEqual(poi.attrs.xpos, "1");
});

test("decodes_entities", () => {
  const root = parseXml("<a v=\"&lt;&gt;&quot;&apos;&#39;&#x41;\"/>");
  assert.strictEqual(root.children[0].attrs.v, "<>\"''A");
});

test("survives_truncation", () => {
  const root = parseXml("<a><b x=\"1\"");
  assert.strictEqual(root.children[0].name, "a");
  assert.doesNotThrow(() => parseXml("<a><b x=\"1"));
  assert.doesNotThrow(() => parseXml("<"));
  assert.doesNotThrow(() => parseXml("<!-- never closed"));
});

test("unquoted_values_and_self_close", () => {
  const a = parseXml("<a><poi x=1/><poi y=\"2\"/></a>").children[0];
  assert.strictEqual(a.children.length, 2);
  assert.strictEqual(a.children[0].attrs.x, "1");
  assert.strictEqual(a.children[1].attrs.y, "2");
  const c = parseXml("<a><![CDATA[ <b/> ]]><c/></a>").children[0];
  assert.deepStrictEqual(c.children.map((e) => e.name), ["c"]);
  const d = parseXml("</z><a><b/></a></q>");
  assert.strictEqual(d.children.length, 1);
  assert.strictEqual(d.children[0].children[0].name, "b");
  const e = parseXml(null);
  assert.deepStrictEqual(e, {name: "#root", attrs: {}, children: []});
});
