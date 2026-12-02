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
