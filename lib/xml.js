// Marker Packs: a lenient XML reader for TacO / Blish packs (pure, tested with node).
// Packs are often not well-formed, so this is a single-pass scanner that never throws:
// unclosed tags close at the end of input, a stray `&` stays literal, text is dropped.
// Loaded in a page it sets `markerXml`; under node it is the module's export.
(function (root) {
  "use strict";

  const NAMED = {lt: "<", gt: ">", quot: "\"", apos: "'", amp: "&"};

  function decode(s) {
    if (s.indexOf("&") < 0) return s;
    return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e) => {
      if (e[0] === "#") {
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return m;
        try { return String.fromCodePoint(n); } catch (_) { return m; }
      }
      return Object.prototype.hasOwnProperty.call(NAMED, e) ? NAMED[e] : m;
    });
  }

  const isSpace = (c) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";

  // Reads attributes from `i` up to `>` or `/>`; returns {attrs, i, selfClose, done}.
  function readTag(text, i) {
    const attrs = {};
    const n = text.length;
    let selfClose = false;
    while (i < n) {
      const c = text[i];
      if (isSpace(c)) { i++; continue; }
      if (c === ">") return {attrs, i: i + 1, selfClose};
      if (c === "/") {
        if (text[i + 1] === ">") return {attrs, i: i + 2, selfClose: true};
        i++; continue;
      }
      let j = i;
      while (j < n && !isSpace(text[j]) && text[j] !== "=" && text[j] !== ">" && text[j] !== "/") j++;
      if (j === i) { i++; continue; }
      const key = text.slice(i, j).toLowerCase();
      i = j;
      while (i < n && isSpace(text[i])) i++;
      let value = "";
      if (text[i] === "=") {
        i++;
        while (i < n && isSpace(text[i])) i++;
        const q = text[i];
        if (q === "\"" || q === "'") {
          const end = text.indexOf(q, i + 1);
          if (end < 0) { value = text.slice(i + 1); i = n; } else { value = text.slice(i + 1, end); i = end + 1; }
        } else {
          let k = i;
          while (k < n && !isSpace(text[k]) && text[k] !== ">" && !(text[k] === "/" && text[k + 1] === ">")) k++;
          value = text.slice(i, k);
          i = k;
        }
      }
      if (!(key in attrs)) attrs[key] = decode(value);
    }
    return {attrs, i: n, selfClose, truncated: true};
  }

  function parseXml(text) {
    const rootEl = {name: "#root", attrs: {}, children: []};
    if (typeof text !== "string") return rootEl;
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const n = text.length;
    const stack = [rootEl];
    let i = 0;
    while (i < n) {
      const lt = text.indexOf("<", i);
      if (lt < 0) break;
      i = lt;
      if (text.startsWith("<!--", i)) {
        const end = text.indexOf("-->", i + 4);
        i = end < 0 ? n : end + 3;
      } else if (text.startsWith("<![CDATA[", i)) {
        const end = text.indexOf("]]>", i + 9);
        i = end < 0 ? n : end + 3;
      } else if (text[i + 1] === "?" || text[i + 1] === "!") {
        const end = text.indexOf(">", i + 2);
        i = end < 0 ? n : end + 1;
      } else if (text[i + 1] === "/") {
        const end = text.indexOf(">", i + 2);
        const name = text.slice(i + 2, end < 0 ? n : end).trim().toLowerCase();
        i = end < 0 ? n : end + 1;
        // Close the nearest open element of that name; a stray close tag is ignored.
        for (let k = stack.length - 1; k > 0; k--) {
          if (stack[k].name === name) { stack.length = k; break; }
        }
      } else {
        let j = i + 1;
        while (j < n && !isSpace(text[j]) && text[j] !== ">" && text[j] !== "/") j++;
        const name = text.slice(i + 1, j).toLowerCase();
        if (!name) { i++; continue; }
        const tag = readTag(text, j);
        const el = {name, attrs: tag.attrs, children: []};
        stack[stack.length - 1].children.push(el);
        if (!tag.selfClose) stack.push(el);
        i = tag.i;
      }
    }
    return rootEl;
  }

  const api = {parseXml};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerXml = api;
})(typeof window === "object" ? window : this);
