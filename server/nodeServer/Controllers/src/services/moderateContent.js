// =====================================================================
// CodeCove content moderation (v2)
//
// Usage:
//   const res = moderateContent("some comment", 2);
//   res.reject      -> true  => refuse the comment
//   res.tooLong     -> true  => refused for length before scanning
//   res.warn        -> true  => something was masked with *
//   res.safeString  -> comment text with masked spans
//   res.matches     -> merged detections: { word, category, severity, action, start, end }
//
// Severity: 1 = mild, 2 = moderate, 3 = strong, 4 = severe, 5 = extreme
// type:     "word"   -> whole-word match (common suffixes allowed for profanity/abuse)
//           "phrase" -> multi-word match
//           "regex"  -> raw regex source, run on the ORIGINAL text
// =====================================================================

export const MAX_COMMENT_LENGTH = 5000;

const w = (term, category, severity, type = "word") => ({ term, category, severity, type });

// Populate from a maintained lexicon rather than hand-editing source.
// Entries: { term: "...", severity: 1-5 }
const HATE_TERMS = [];

const RAW_WORDS = [
  // ---------- PROFANITY ----------
  ...["damn", "crap", "piss", "hell"].map(t => w(t, "profanity", 1)),
  w("ass", "profanity", 2),
  ...["shit", "bullshit", "asshole", "bitch", "dick", "prick", "cock", "pussy", "twat", "wanker"]
    .map(t => w(t, "profanity", 3)),
  ...["fuck", "fucking", "fucker", "motherfucker", "wtf", "stfu"].map(t => w(t, "profanity", 4)),
  w("cunt", "profanity", 5),

  // ---------- ABUSE (insults aimed at a person) ----------
  ...["idiot", "stupid", "dumb", "fool", "loser", "clown", "jerk", "nasty", "noob"].map(t => w(t, "abuse", 1)),
  ...["moron", "ugly", "pathetic", "useless", "trash", "braindead"].map(t => w(t, "abuse", 2)),
  ...["worthless", "disgusting", "bastard", "scumbag", "retard", "imbecile", "whore", "slut"]
    .map(t => w(t, "abuse", 3)),
  w("shut up", "abuse", 1, "phrase"),
  w("nobody likes you", "abuse", 2, "phrase"),
  w("you suck", "abuse", 2, "phrase"),
  w("garbage dev", "abuse", 2, "phrase"),
  w("go to hell", "abuse", 3, "phrase"),

  // ---------- HATE (populated from HATE_TERMS) ----------
  ...HATE_TERMS.map(({ term, severity }) => w(term, "hate", severity)),

  // ---------- HARASSMENT / SELF-HARM BAITING ----------
  w("kys", "harassment", 5),
  w("kill yourself", "harassment", 5, "phrase"),
  w("go die", "harassment", 5, "phrase"),
  w("hope you die", "harassment", 5, "phrase"),
  w("end yourself", "harassment", 5, "phrase"),
  w("i know where you live", "harassment", 5, "phrase"),
  w("doxx", "harassment", 4),
  w("dox you", "harassment", 4, "phrase"),

  // ---------- VIOLENCE (targeted / explicit only) ----------
  w("beat you up", "violence", 2, "phrase"),
  w("punch you", "violence", 2, "phrase"),
  w("slap you", "violence", 2, "phrase"),
  w("smash your face", "violence", 3, "phrase"),
  w("i will hurt you", "violence", 3, "phrase"),
  w("i will kill you", "violence", 5, "phrase"),
  w("i'll kill you", "violence", 5, "phrase"),
  w("gonna kill you", "violence", 5, "phrase"),
  w("i will shoot you", "violence", 5, "phrase"),
  w("i will stab you", "violence", 5, "phrase"),
  w("shoot you", "violence", 4, "phrase"),
  w("stab you", "violence", 4, "phrase"),
  w("strangle you", "violence", 4, "phrase"),
  w("murder you", "violence", 5, "phrase"),
  w("bomb threat", "violence", 5, "phrase"),
  w("blow up the office", "violence", 5, "phrase"),
  w("mass shooting", "violence", 5, "phrase"),
  w("terrorist attack", "violence", 4, "phrase"),
  w("torture you", "violence", 5, "phrase"),
  w("rape", "violence", 5),
  w("rapist", "violence", 5),

  // ---------- SEXUAL / NSFW ----------
  w("nsfw", "sexual", 2),
  // "xxx" is common as a placeholder in code (xxx-xxx, xxxxxxxx); kept low on purpose.
  w("xxx", "sexual", 2),
  ...["porn", "pornography", "pornographic", "hentai", "sexting", "hardcore porn"]
    .map(t => w(t, "sexual", 4, t.includes(" ") ? "phrase" : "word")),
  ...["nudes", "nude photos", "send nudes", "sex videos", "explicit sex", "sex tape"]
    .map(t => w(t, "sexual", 4, t.includes(" ") ? "phrase" : "word")),
  w("onlyfans", "sexual", 3),
  w("adult webcam", "sexual", 5, "phrase"),
  w("sex chat", "sexual", 4, "phrase"),

  // ---------- SPAM ----------
  w("buy now", "spam", 2, "phrase"),
  w("limited offer", "spam", 2, "phrase"),
  w("act fast", "spam", 2, "phrase"),
  w("subscribe now", "spam", 2, "phrase"),
  w("dm me for", "spam", 2, "phrase"),
  w("check my profile", "spam", 2, "phrase"),
  w("follow for follow", "spam", 2, "phrase"),
  w("f4f", "spam", 2),
  w("promo code", "spam", 2, "phrase"),
  w("discount code", "spam", 2, "phrase"),
  w("cheap followers", "spam", 4, "phrase"),
  w("followers cheap", "spam", 4, "phrase"),
  w("buy followers", "spam", 4, "phrase"),
  w("buy likes", "spam", 4, "phrase"),
  w("fake followers", "spam", 4, "phrase"),
  w("cheap views", "spam", 4, "phrase"),
  w("seo services", "spam", 3, "phrase"),
  w("work from home earn", "spam", 4, "phrase"),
  w("([a-z!?])\\1{7,}", "spam", 2, "regex"), // aaaaaaaa / !!!!!!!! flooding (raw text)

  // ---------- SCAM ----------
  w("free money", "scam", 4, "phrase"),
  w("earn cash", "scam", 4, "phrase"),
  w("make money fast", "scam", 4, "phrase"),
  w("double your bitcoin", "scam", 5, "phrase"),
  w("crypto giveaway", "scam", 5, "phrase"),
  w("guaranteed profit", "scam", 5, "phrase"),
  w("win prize", "scam", 4, "phrase"),
  w("you have won", "scam", 4, "phrase"),
  w("lottery winner", "scam", 4, "phrase"),
  w("investment opportunity", "scam", 3, "phrase"),
  w("send me your password", "scam", 5, "phrase"),
  w("verify your account", "scam", 4, "phrase"),
  w("claim your reward", "scam", 4, "phrase"),

  // ---------- LINKS ----------
  ...["bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "shorturl.at"]
    .map(t => w(t, "link", 3, "phrase")),
  w("t\\.me\\/", "link", 4, "regex"),         // Telegram
  w("discord\\.gg\\/", "link", 3, "regex"),   // Discord invites
  w("wa\\.me\\/", "link", 4, "regex"),        // WhatsApp
  ...["click link", "click here", "visit site", "open link", "go to this link", "link in bio"]
    .map(t => w(t, "link", 2, "phrase")),
  w("https?:\\/\\/[^\\s]+", "link", 2, "regex"),
  w("\\bwww\\.[^\\s]+", "link", 2, "regex"),
  // Spammy TLDs (deliberately NOT .top/.click/.work, they look like JS: window.top, el.click)
  w("\\b[a-z0-9-]+\\.(xyz|loan|gq|tk|cf)\\b", "link", 4, "regex")
];

// Links to these hosts are exempt from LINK rules only (not content rules).
const SAFE_LINK_DOMAINS = [
  "github.com", "gist.github.com", "gitlab.com", "bitbucket.org",
  "stackoverflow.com", "stackexchange.com", "developer.mozilla.org",
  "codepen.io", "codesandbox.io", "jsfiddle.net", "replit.com",
  "npmjs.com", "pypi.org", "docs.python.org", "react.dev",
  "nodejs.org", "dev.to", "medium.com", "youtube.com", "youtu.be",
  "localhost", "127.0.0.1"
];

// Normal developer phrases: matches entirely inside these are ignored.
const DEV_SAFE_PHRASES = [
  "kill process", "kill -9", "kill switch", "kill the server", "kill the thread",
  "kill the container", "pkill", "killall", "process killed",
  "fork bomb", "zip bomb", "logic bomb", "memory bomb",
  "burn cpu", "burn rate", "burn down chart", "burndown",
  "shoot yourself in the foot", "troubleshoot", "shell script", "hello world"
];

// Inside code spans (fenced or inline), these categories are not reported.
// Threats, links, scams and hate are still scanned everywhere.
const CODE_EXEMPT = ["profanity", "abuse", "sexual"];

// Suffixes allowed on whole-word profanity/abuse: fucked, pissed, bitches, trashy.
const SUFFIX = "(?:e?s|ed|er|ers|ing|y)?";
const SUFFIXABLE = new Set(["profanity", "abuse"]);

// Action per category + severity. A rule applies when category is listed
// AND severity >= minSeverity. If both a mask and a reject rule apply, reject wins.
const rule = (categories, minSeverity, action) => ({ categories, minSeverity, action });

export const MODERATION_LEVELS = {
  0: { name: "Relaxed", rules: [
    rule(["profanity", "abuse", "harassment", "violence", "sexual"], 5, "mask"),
    rule(["hate"], 4, "mask"),
    rule(["hate"], 5, "reject")
  ]},
  1: { name: "Standard", rules: [
    rule(["profanity", "abuse", "harassment", "violence", "sexual"], 4, "mask"),
    rule(["hate"], 3, "mask"),
    rule(["hate"], 5, "reject"),
    rule(["spam", "scam", "link"], 2, "reject")
  ]},
  2: { name: "Strict", rules: [
    rule(["profanity", "abuse", "harassment", "sexual"], 2, "mask"),
    rule(["violence"], 4, "reject"), // high violence blocked, low allowed
    rule(["hate"], 2, "mask"),
    rule(["hate"], 4, "reject"),
    rule(["spam", "scam", "link"], 2, "reject")
  ]},
  3: { name: "Very strict", rules: [
    rule(["profanity", "abuse", "harassment", "sexual", "violence"], 1, "mask"),
    rule(["hate"], 1, "mask"),
    rule(["hate"], 3, "reject"),
    rule(["spam", "scam", "link"], 1, "reject")
  ]},
  4: { name: "Max", rules: [ // any match rejects the comment
    rule(["profanity", "abuse", "harassment", "sexual", "violence", "hate", "spam", "scam", "link"], 1, "reject")
  ]}
};

export const DEFAULT_LEVEL = 1;
export const MAX_LEVEL = 4;

// ---------------------------------------------------------------------
// Text folding
//
// Produces a lowercase, "de-disguised" copy of the text used for word
// and phrase matching: strips zero-width chars and diacritics, maps
// leetspeak and common lookalike characters. Every folded character
// records its position in the original text, so matches can be mapped
// back for masking and reporting. This works even when one original
// character folds to several (or none).
// ---------------------------------------------------------------------

const LEET = {
  "@": "a", "4": "a", "8": "b", "3": "e", "1": "i", "!": "i", "|": "i",
  "0": "o", "5": "s", "$": "s", "7": "t", "2": "z", "6": "g", "9": "g"
};

const CHAR_MAP = {
  // Cyrillic / Greek lookalikes
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x",
  "і": "i", "ѕ": "s", "ԁ": "d", "ɡ": "g",
  // Typographic apostrophes/dashes so "i’ll" matches "i'll"
  "’": "'", "‘": "'", "–": "-", "—": "-"
};

const ZERO_WIDTH = /[\u00AD\u200B-\u200D\u2060\uFEFF]/;
const COMBINING = /[\u0300-\u036f]/g;

const foldChar = (ch) => {
  if (ZERO_WIDTH.test(ch)) return "";
  const base = ch.normalize("NFKD").replace(COMBINING, "").toLowerCase();
  let out = "";
  for (const c of base) out += CHAR_MAP[c] ?? LEET[c] ?? c;
  return out;
};

const foldText = (text) => {
  let folded = "";
  const map = []; // map[i] = index in the original text that produced folded[i]
  for (let i = 0; i < text.length; i++) {
    const out = foldChar(text[i]);
    for (let j = 0; j < out.length; j++) {
      folded += out[j];
      map.push(i);
    }
  }
  return { folded, map };
};

// [start, end) in folded text -> [start, end) in original text
const toOriginal = (map, s, e) => [map[s], map[e - 1] + 1];

// ---------------------------------------------------------------------
// Pattern compilation (runs once at load)
// ---------------------------------------------------------------------

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Gaps allowed between letters: "f.u.c.k", "f_u_c_k", "f u c k", and repeats ("fuuuck").
const SEP = "[\\s._*\\-]{0,2}";

const tokenPattern = (token) =>
  [...token]
    .map((ch) => (/[a-z]/i.test(ch) ? `${escapeRe(ch)}+` : escapeRe(ch)))
    .join(SEP);

const termPattern = (term) =>
  foldText(term.toLowerCase()).folded
    .split(/\s+/)
    .filter(Boolean)
    .map(tokenPattern)
    .join("[\\s._*\\-]+");

const COMPILED_WORDS = RAW_WORDS.map((item) => {
  if (item.type === "regex") {
    return { ...item, raw: true, regex: new RegExp(item.term, "gi") };
  }
  const suffix = item.type === "word" && SUFFIXABLE.has(item.category) ? SUFFIX : "";
  return {
    ...item,
    raw: false,
    regex: new RegExp(`\\b${termPattern(item.term)}${suffix}\\b`, "gi")
  };
});

const SAFE_PHRASE_REGEXES = DEV_SAFE_PHRASES.map(
  (p) => new RegExp(`(?<!\\w)${termPattern(p)}(?!\\w)`, "gi")
);

const URL_SCAN = /(?:https?:\/\/|www\.)[^\s]+/gi;
const CODE_SCAN = /```[\s\S]*?(?:```|$)|`[^`\n]+`/g;

const isSafeHost = (url) => {
  const host = url
    .replace(/^https?:\/\//i, "")
    .split(/[\/?#:]/)[0]
    .replace(/\.+$/, "")
    .toLowerCase();
  return SAFE_LINK_DOMAINS.some((d) => host === d || host.endsWith("." + d));
};

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------

const resolveLevel = (level) => {
  const n = Number(level);
  if (!Number.isFinite(n)) return DEFAULT_LEVEL;
  return Math.min(MAX_LEVEL, Math.max(0, Math.floor(n)));
};

// Returns "reject" | "mask" | "allow" for this item at this level.
const getAction = (item, rules) => {
  let action = "allow";
  for (const r of rules) {
    if (r.categories.includes(item.category) && item.severity >= r.minSeverity) {
      if (r.action === "reject") return "reject";
      action = "mask";
    }
  }
  return action;
};

// Ranges (in original text) where some categories should not be reported.
const findSuppressionRanges = (text, folded, map) => {
  const devSafe = [];
  for (const re of SAFE_PHRASE_REGEXES) {
    for (const m of folded.matchAll(re)) {
      devSafe.push(toOriginal(map, m.index, m.index + m[0].length));
    }
  }

  const safeLinks = [];
  for (const m of text.matchAll(URL_SCAN)) {
    if (isSafeHost(m[0])) safeLinks.push([m.index, m.index + m[0].length]);
  }

  const codeSpans = [];
  for (const m of text.matchAll(CODE_SCAN)) {
    codeSpans.push([m.index, m.index + m[0].length]);
  }

  return [
    { ranges: devSafe, categories: null },          // dev phrases: all categories
    { ranges: safeLinks, categories: ["link"] },    // trusted hosts: links only
    { ranges: codeSpans, categories: CODE_EXEMPT }  // code: non-threat categories only
  ];
};

const isSuppressed = (start, end, category, suppressions) =>
  suppressions.some(({ ranges, categories }) =>
    (categories === null || categories.includes(category)) &&
    ranges.some(([s, e]) => start >= s && end <= e)
  );

const ACTION_RANK = { allow: 0, mask: 1, reject: 2 };

// Merges overlapping hits into single spans. Reject beats mask; the
// most severe hit names the category.
const mergeHits = (hits) => {
  const groups = [];
  const sorted = [...hits].sort((a, b) => a.start - b.start || b.severity - a.severity);
  for (const h of sorted) {
    const last = groups[groups.length - 1];
    if (last && h.start < last.end) {
      last.end = Math.max(last.end, h.end);
      if (ACTION_RANK[h.action] > ACTION_RANK[last.action]) last.action = h.action;
      if (h.severity > last.severity) {
        last.severity = h.severity;
        last.category = h.category;
      }
    } else {
      groups.push({ ...h });
    }
  }
  return groups;
};

// ---------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------

export const moderateContent = (text, level = DEFAULT_LEVEL, screenAudience = false) => {
  const lvl = resolveLevel(level);

  const result = {
    level: lvl,
    warn: false,
    reject: false,
    tooLong: false,
    safeString: text,
    matches: []
  };

  if (typeof text !== "string" || !text.trim()) return result;

  if (text.length > MAX_COMMENT_LENGTH) {
    result.reject = true;
    result.tooLong = true;
    return result;
  }

  const rules = MODERATION_LEVELS[lvl].rules;
  const { folded, map } = foldText(text);
  const suppressions = findSuppressionRanges(text, folded, map);
  const hits = [];

  for (const item of COMPILED_WORDS) {
    const action = getAction(item, rules);
    if (action === "allow") continue; // this level ignores the item entirely

    const haystack = item.raw ? text : folded;
    for (const m of haystack.matchAll(item.regex)) {
      if (!m[0]) continue;
      const [start, end] = item.raw
        ? [m.index, m.index + m[0].length]
        : toOriginal(map, m.index, m.index + m[0].length);

      // The normalizer folds long runs into three repeated letters. Do not
      // label a run of filler text (or a masked identifier) as adult material.
      if (screenAudience && item.term === "xxx" && /^x{4,}$/i.test(text.slice(start,end))) continue;
      if (screenAudience && (item.category === "sexual" ||
          (["violence", "hate"].includes(item.category) && item.severity >= 4))) {
        result.prohibited = true;
        return result;
      }
      if (isSuppressed(start, end, item.category, suppressions)) continue;

      hits.push({ start, end, category: item.category, severity: item.severity, action });
    }
  }

  const maskRanges = [];
  for (const g of mergeHits(hits)) {
    result.matches.push({
      word: text.slice(g.start, g.end),
      category: g.category,
      severity: g.severity,
      action: g.action,
      start: g.start,
      end: g.end
    });

    if (g.action === "reject") result.reject = true;
    if (g.action === "mask") {
      result.warn = true;
      maskRanges.push([g.start, g.end]);
    }
  }

  if (maskRanges.length) {
    const chars = text.split("");
    for (const [s, e] of maskRanges) {
      for (let i = s; i < e; i++) chars[i] = "*";
    }
    result.safeString = chars.join("");
  }

  return result;
};