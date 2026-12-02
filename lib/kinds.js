// Marker Packs: decide a marker's kind and a trail's travel mode from names (pure, tested with node).
// Precision beats coverage: a rule that is unsure is left out, and null means "keep the pack's image".
// Loaded in a page it sets `markerKinds`; under node it is the module's export.
(function (root) {
  "use strict";

  const KINDS = ["waypoint", "vista", "heropoint", "poi", "heart", "jump", "chest", "gathering",
    "fishing", "dig", "mount", "glide", "checkpoint", "start", "finish", "fight", "collectible",
    "interact", "info", "vendor", "direction"];
  const MODES = ["foot", "mount", "glide", "jp"];

  // Exact images (SHA-1 hex of the file) to a kind, or "keep" for the pack's own image.
  // Filled from the in-game check; changing it bumps the index format.
  const OVERRIDES = {};

  const IMAGE_EXT = /\.(?:png|jpe?g|gif|bmp|tga|dds|webp|trl)$/i;

  // Lower-case, "-", "_" and "." as spaces, runs of spaces collapsed.
  function norm(s) {
    return String(s == null ? "" : s).toLowerCase().replace(/[-_.]/g, " ").replace(/\s+/g, " ").trim();
  }

  // The base name without folders or image extension, normalised.
  function nameText(s) {
    let b = String(s == null ? "" : s);
    b = b.slice(Math.max(b.lastIndexOf("/"), b.lastIndexOf("\\")) + 1).replace(IMAGE_EXT, "");
    return norm(b);
  }

  // Ordered, first hit wins. A null kind is a deliberate stop: the name says "not one of ours".
  // Specific before general: start and finish beat jump and the rest; chest and dig beat jump.
  // An invisible or trigger image: never themed, as an icon or as a trail.
  const BLANK = /\b(?:blank|invisible|transparent|hidden|trigger|nothing)\b|^empty$/;
  const RULES = [
    // an invisible or trigger image must never grow an icon
    [null, BLANK],
    // a numbered label keeps its number whatever category it sits in
    [null, /^\d+$|\bnumber\w*/],
    // speed mushrooms and boosts are not a kind, and must not fall into gathering
    [null, /\b(?:speed|boost)\w*/],
    ["start", /\bstart(?:s|ing|signs?)?\b/],
    ["finish", /\bfinish\w*|\bgoal\b|\bjps? end\b|\bend (?:of )?jps?\b/],
    // "treasurehunter" is a dig-spot person, not a chest (the spaced "treasure hunt" is a dig)
    [null, /treasurehunt/],
    ["dig", /\bdig(?:ging|s)?\b|\bsniff\w*|\bburglar\w*|\btreasure hunt\w*/],
    ["chest", /chests?\b(?! ?(?:armou?r|pieces?|guards?|plates?))|\bcoffers?\b|caches?\b|\bloot\b/],
    // route signs (teleport, gathering-route signs) are not the thing they sit beside
    [null, /\bsigns?\b/],
    ["waypoint", /\bwaypoints?\b|\bway ?points?\b|\bwps?\b/],
    [null, /\bteleport\w*/],
    ["vista", /\bvistas?\b/],
    ["heropoint", /\bhero ?points?\b|\bhps?\b|\bhpm\b|\bskill challenges?\b/],
    ["poi", /\bpoint of interest\b|\bpoints of interest\b|\bpointofinterest\b|\bpois?\b/],
    ["heart", /\bhearts?\b(?! of\b)|\brenown\b/],
    ["jump", /\bjumps?\b|\bjumping\b|\bjps?\b|\bjumponspot\b/],
    ["checkpoint", /\bcheck ?points?\b|\bcps?\b/],
    ["fishing", /\bfish(?:ing|es)?\b/],
    ["mount", /\bmounts?\b(?! of\b)(?! \w)|\bspringers?\b|\bskyscales?\b|\braptors?\b|\bgriffons?\b|\bbeetles?\b(?! races?\b)|\bjackals?\b|\bskimmers?\b|\bwarclaws?\b|\bturtles?\b/],
    ["glide", /\bgl(?:ide|ides|iding|ider)\b|\bupdrafts?\b/],
    ["gathering", /nodes?\b|\bores?\b|\b(?:amber|unrefined|copper|iron|silver|gold|platinum|mithril|orichalcum|adamantine|obsidian)ores?\b|\bwood\b|\bherbs?\b|\bharvest\w*|\bgather\w*|\bmussels?\b|\bmushrooms?\b/],
    ["interact", /\binteract\w*/],
    ["fight", /\bkills?\b|\bboss(?:es)?\b|\benem(?:y|ies)\b|\bchampions?\b/],
    ["collectible", /\bcollect\w*|\bfragments?\b|\bachievements?\b|\binsights?\b|\blanterns?\b/],
    ["vendor", /vendors?\b|\bmerchants?\b/],
    ["info", /\binfo(?:rmation)?\b|\bnotes?\b|\bhints?\b|\bwarnings?\b|\bcautions?\b|\btips?\b/],
    ["direction", /\barrows?\b|\bdirections?\b|\bpointers?\b|\bchevrons?\b/],
  ];

  // undefined: no rule fired; null: a rule says "none of ours"; a string: the kind.
  function ruleOf(text) {
    if (text === "") return undefined;
    for (const [kind, re] of RULES) if (re.test(text)) return kind;
    return undefined;
  }

  function kindOfName(s) {
    const r = ruleOf(nameText(s));
    return r === undefined ? null : r;
  }

  // File first, then the leaf category name, then its parent. A deliberate null stops the search.
  function kindOf(m) {
    const o = m || {};
    const texts = [o.file == null ? "" : nameText(o.file), norm(o.leaf), norm(o.parent)];
    for (let i = 0; i < texts.length; i++) {
      const r = ruleOf(texts[i]);
      if (r === null) return null;
      if (r === "mount" && i > 0) continue; // a category called "Beetle Races" or "Mount X" is not a mount
      if (r !== undefined) return r;
    }
    return null;
  }

  const MODE_RULES = [
    ["glide", /\bgl(?:ide|ides|iding|ider)\b|\bgriffons?\b|\bgtrek\b|\bupdrafts?\b/],
    ["mount", /\bmounts?\b(?! of\b)(?! \w)|\bmounted\b|\bspringers?\b|\bskyscales?\b|\braptors?\b|\bbeetles?\b(?! races?\b)|\bjackals?\b|\bskimmers?\b|\bwarclaws?\b|\bturtles?\b/],
    ["jp", /\bjps?\b|\bjumping puzzles?\b|\bjump puzzles?\b|\bjumps?\b/],
    ["foot", /\bfoot\b|\bbarefoot\b|\bon foot\b|\bwalk(?:ing)?\b/],
  ];
  const GATHER = /\bgather\w*|\bharvest\w*|\bnodes?\b|\bores?\b|\bherbs?\b|\bwood\b|\bmining\b|\blogging\b|\bforaging\b|\bplants?\b|\bmushrooms?\b|\bmussels?\b/;

  // undefined: says nothing; null: gathering, or more than one mode; else the mode.
  function modeOfText(t) {
    if (t === "") return undefined;
    const found = MODE_RULES.filter(([, re]) => re.test(t)).map(([m]) => m);
    if (GATHER.test(t)) return null;
    if (found.length === 0) return undefined;
    return found.length === 1 ? found[0] : null;
  }

  // The texture first; the category names only when the texture says nothing. If leaf and parent
  // name different modes there is no badge.
  function trailMode(t) {
    const o = t || {};
    const texT = o.texture == null ? "" : nameText(o.texture);
    const leafT = norm(o.leaf);
    const parentT = norm(o.parent);
    // gathering trails get no badge, whichever text says so
    if (GATHER.test(texT) || GATHER.test(leafT) || GATHER.test(parentT)) return null;
    const tex = modeOfText(texT);
    if (tex !== undefined) return tex;
    const leaf = modeOfText(leafT);
    const parent = modeOfText(parentT);
    if (leaf === undefined) return parent === undefined ? null : parent;
    if (parent === undefined || parent === leaf) return leaf;
    return null;
  }

  // effect words also as a suffix (campfire, bluefire); "ice" only as a word start (police, notice)
  const EFFECT = /(?:fire|flame|water|glow|lava|poison|frost|smok|spark|magic|energy|rainbow|beam)|\bice/;
  const DIRECTION = /\b(?:arrows?|pointers?|dash(?:es|ed)?|lines?|trails?|paths?|routes?|modes?|chevrons?)\b/;

  // A texture that is a plain direction or travel texture (the theme may replace it); effects and
  // invisible or trigger textures never, even when the probe can't tell.
  function isDirectionTexture(name) {
    const t = nameText(name);
    if (t === "" || EFFECT.test(t) || BLANK.test(t)) return false;
    return DIRECTION.test(t) || MODE_RULES.some(([, re]) => re.test(t));
  }

  const api = {KINDS, MODES, OVERRIDES, nameText, kindOfName, kindOf, trailMode, isDirectionTexture};
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markerKinds = api;
})(typeof window === "object" ? window : this);
