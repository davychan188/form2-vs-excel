/**
 * Form 2 Tree Risk Assessment field extraction.
 * Housing Department Form 2 layout: labels and values are positioned;
 * pdf.js reading order often puts the value BEFORE the English label.
 * Prefer coordinate proximity (value to the right of / near the label).
 */

export function itemsFromTextContent(content) {
  return (content.items || [])
    .filter((it) => it && typeof it.str === 'string' && it.str.trim())
    .map((it) => ({
      str: it.str.trim(),
      x: it.transform[4],
      y: it.transform[5],
      w: it.width || 0,
    }));
}

function findLabel(items, patterns) {
  for (const p of patterns) {
    const re = typeof p === 'string' ? new RegExp(p, 'i') : p;
    const hit = items.find((it) => re.test(it.str));
    if (hit) return hit;
  }
  return null;
}

function nearestNumber(items, label, opts = {}) {
  if (!label) return 0;
  const {
    maxDy = 20,
    minDx = -8,
    maxDx = 180,
    minVal = null,
    maxVal = null,
  } = opts;
  const cands = items.filter((it) => {
    if (!/^\d+(?:\.\d+)?$/.test(it.str)) return false;
    const v = parseFloat(it.str);
    if (!Number.isFinite(v)) return false;
    if (minVal != null && v < minVal) return false;
    if (maxVal != null && v > maxVal) return false;
    const dy = Math.abs(it.y - label.y);
    const dx = it.x - label.x;
    return dy <= maxDy && dx >= minDx && dx <= maxDx;
  });
  cands.sort((a, b) => {
    const da = Math.hypot(a.x - label.x, a.y - label.y);
    const db = Math.hypot(b.x - label.x, b.y - label.y);
    return da - db;
  });
  return cands[0] ? parseFloat(cands[0].str) : 0;
}

function padTime(h, m) {
  return `${String(parseInt(h, 10)).padStart(2, '0')}:${String(parseInt(m, 10)).padStart(2, '0')}`;
}

function isValidHourMinute(h, m) {
  const hh = parseInt(h, 10);
  const mm = parseInt(m, 10);
  return Number.isInteger(hh) && Number.isInteger(mm) && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

function nearestDate(items, label, opts = {}) {
  if (!label) return '';
  const {
    maxDy = 22,
    minDx = -8,
    maxDx = 260,
    maxX = Infinity,
    minX = -Infinity,
  } = opts;
  const cands = items.filter((it) => {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(it.str)) return false;
    const dy = Math.abs(it.y - label.y);
    const dx = it.x - label.x;
    return dy <= maxDy && dx >= minDx && dx <= maxDx && it.x <= maxX && it.x >= minX;
  });
  cands.sort((a, b) => {
    const da = Math.hypot(a.x - label.x, a.y - label.y);
    const db = Math.hypot(b.x - label.x, b.y - label.y);
    return da - db;
  });
  return cands[0] ? cands[0].str : '';
}

function nearestTimePart(items, label, maxVal) {
  if (!label) return null;
  const cands = items.filter((it) => {
    if (!/^\d{1,2}$/.test(it.str)) return false;
    const v = parseInt(it.str, 10);
    if (v < 0 || v > maxVal) return false;
    const dy = Math.abs(it.y - label.y);
    const dx = Math.abs(it.x - label.x);
    return dy <= 24 && dx <= 22;
  });
  cands.sort((a, b) => {
    const da = Math.hypot(a.x - label.x, a.y - label.y);
    const db = Math.hypot(b.x - label.x, b.y - label.y);
    return da - db;
  });
  return cands[0] ? cands[0].str : null;
}

function timeRightOfDate(items, dateStr, lastLabel) {
  if (!dateStr) return '';
  const dateItems = items.filter((it) => it.str === dateStr);
  for (const dateItem of dateItems) {
    const maxX = lastLabel ? lastLabel.x - 2 : dateItem.x + 120;
    const parts = items
      .filter((it) => {
        if (it === dateItem) return false;
        const dy = Math.abs(it.y - dateItem.y);
        return dy <= 10 && it.x > dateItem.x && it.x < maxX;
      })
      .sort((a, b) => a.x - b.x);

    const colon = parts.find((it) => /^\d{1,2}:\d{2}$/.test(it.str));
    if (colon) {
      const [h, m] = colon.str.split(':');
      if (isValidHourMinute(h, m)) return padTime(h, m);
    }

    const nums = parts.filter((it) => /^\d{1,2}$/.test(it.str));
    if (nums.length >= 2 && isValidHourMinute(nums[0].str, nums[1].str)) {
      return padTime(nums[0].str, nums[1].str);
    }
  }
  return '';
}

function textRightOf(items, label, opts = {}) {
  if (!label) return '';
  const { maxDy = 10, minDx = 4, maxX = label.x + 280, allow = () => true } = opts;
  const parts = items
    .filter((it) => {
      if (it === label) return false;
      const dy = Math.abs(it.y - label.y);
      const dx = it.x - label.x;
      return dy <= maxDy && dx >= minDx && it.x <= maxX && allow(it);
    })
    .sort((a, b) => a.x - b.x);
  return parts.map((p) => p.str).join(' ').trim();
}

function officerFromItems(items) {
  const label = findLabel(items, [/Inspection Officer/i, /巡查人員/]);
  if (!label) return '';
  const post = findLabel(items, [/^Post\b/i, /職位/]);
  const maxX = post ? post.x - 2 : label.x + 220;
  const name = textRightOf(items, label, {
    maxX,
    allow: (it) =>
      /[A-Za-z]/.test(it.str) &&
      !/Inspection|Officer|巡查|人員|Post|職位/.test(it.str),
  });
  return name.replace(/\s+/g, ' ').trim();
}

function fileRefFromItems(items) {
  const label = findLabel(items, [/File Ref/i, /檔案編號/]);
  if (!label) return '';
  const freq = findLabel(items, [/Inspection Frequency/i, /巡查週期/]);
  const timeSpent = findLabel(items, [/Inspection Time Spent/i, /是次巡查所用時間/]);
  let maxX = label.x + 280;
  for (const stop of [freq, timeSpent]) {
    if (stop && stop.y < label.y - 8) continue; // different row below
    if (stop && stop.x > label.x) maxX = Math.min(maxX, stop.x - 2);
  }
  const val = textRightOf(items, label, {
    maxX,
    allow: (it) =>
      /[A-Z0-9\-]/i.test(it.str) &&
      !/File\s*Ref|檔案編號|Inspection|Frequency|Time Spent/i.test(it.str),
  });
  const m = val.match(/[A-Z0-9][A-Z0-9\-]{4,}/i);
  return m ? m[0] : val;
}


const TRIAGE_CANON = { black: 'Black', red: 'Red', orange: 'Orange', yellow: 'Yellow', nil: 'NIL' };
const NO_TRIAGE_CANON = 'No Triage colour';
const NO_TRIAGE_RE = /^no\s+triage\s+colou?r$/i;
const NO_TRIAGE_ZH_RE = /^(沒有|無|不)分流顏色$/;
const TRIAGE_VALUE_RE = 'No\\s+Triage\\s+colou?r|沒有分流顏色|無分流顏色|不分流顏色|Black|Red|Orange|Yellow|NIL';

/**
 * Normalize a triage colour token to Black / Red / Orange / Yellow / NIL
 * or "No Triage colour". Returns '' for anything else so nearby words
 * (including a lone "No") are not treated as a colour.
 */
export function normalizeTriageColour(value) {
  const collapsed = String(value || '').trim().replace(/\s+/g, ' ');
  if (!collapsed) return '';
  if (NO_TRIAGE_RE.test(collapsed) || NO_TRIAGE_ZH_RE.test(collapsed.replace(/\s+/g, ''))) {
    return NO_TRIAGE_CANON;
  }
  return TRIAGE_CANON[collapsed.toLowerCase()] || '';
}

export function extractTriageColourFromItems(items) {
  const label = findLabel(items, [/^Triage Colou?r/i, /^分流顏色/]);
  if (!label) return '';
  const cands = items.filter((it) => {
    if (it === label) return false;
    if (!normalizeTriageColour(it.str)) return false;
    const dy = Math.abs(it.y - label.y);
    const dx = it.x - label.x;
    return dy <= 22 && dx >= 4 && dx <= 220;
  });
  cands.sort((a, b) => {
    const da = Math.hypot(a.x - label.x, a.y - label.y);
    const db = Math.hypot(b.x - label.x, b.y - label.y);
    return da - db;
  });
  if (cands[0]) return normalizeTriageColour(cands[0].str);

  // Value may be split across tokens, e.g. "No" + "Triage" + "colour".
  const nearby = items
    .filter((it) => {
      if (it === label) return false;
      const dy = Math.abs(it.y - label.y);
      const dx = it.x - label.x;
      return dy <= 22 && dx >= 4 && dx <= 220;
    })
    .sort((a, b) => a.x - b.x || b.y - a.y);
  let acc = '';
  for (const it of nearby) {
    acc = acc ? `${acc} ${it.str}` : it.str;
    const n = normalizeTriageColour(acc);
    if (n) return n;
  }
  return '';
}

/**
 * Flat-text fallback: only accept the known colours / "No Triage colour"
 * near the label. Handles label-then-value (including pdf.js order with
 * other fields in between) and value-then-label.
 */
export function extractTriageColourFromFlatText(text) {
  const clean = String(text).replace(/\s+/g, ' ');
  const patterns = [
    new RegExp(`(?<!No\\s)Triage Colou?r(?:\\s*分流顏色)?[\\s\\S]{0,220}?(${TRIAGE_VALUE_RE})`, 'i'),
    new RegExp(`分流顏色[\\s\\S]{0,220}?(${TRIAGE_VALUE_RE})`, 'i'),
    new RegExp(`(${TRIAGE_VALUE_RE})(?:\\s+\\S+){0,8}\\s+(?:Triage Colou?r|分流顏色)`, 'i'),
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m) return normalizeTriageColour(m[1]);
  }
  return '';
}

/**
 * Light normalize for Tree Species comparison: trim and collapse whitespace.
 * Display should keep the extracted spelling / capitalization.
 */
export function normalizeSpeciesForCompare(value) {
  return String(value || '').trim().replace(/\s+/g, ' ');
}

const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]/;

/**
 * Drop a trailing 「/中文名」 or 「／中文名」 vernacular (spaces around the slash OK).
 * Only strips when the segment after the last slash contains CJK characters.
 * Used for comparison only; display should keep the original Excel text.
 */
function stripTrailingChineseVernacular(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  const m = raw.match(/^(.*)[\/\uFF0F]([^\/\uFF0F]*)$/);
  if (m && CJK_RE.test(m[2])) return m[1].trim();
  return raw;
}

/**
 * Comparison key for a Tree Species value: scientific name only,
 * lowercased, with whitespace, punctuation, and hybrid ×/x normalized.
 */
export function scientificNameForCompare(value) {
  let s = stripTrailingChineseVernacular(value);
  if (!s) return '';
  s = s.normalize('NFKC');
  s = s.replace(/[\u00D7\u2715\u2716]/g, ' x ');
  s = s.toLowerCase();
  s = s.replace(/[.,;:!?()[\]{}<>'"`~_\-–—]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

/** True when two Tree Species values share the same scientific name. */
export function speciesScientificNamesMatch(a, b) {
  return scientificNameForCompare(a) === scientificNameForCompare(b);
}

export function isExcelSpeciesHeader(header) {
  const s = String(header || '').replace(/\s+/g, ' ').trim();
  return /樹種/.test(s) || /tree\s*species/i.test(s) || /^species\b/i.test(s);
}

const SPECIES_LABEL_TOKEN =
  /^(Tree|Species|Triage|Colou?r|Height|Crown|Spread|Dept\.?|ID|TMCP|Location|Inspection|Officer|Aggregated|DBH|Trunks?|Status|Black|Red|Orange|Yellow|NIL|No\.?|of|Information|樹種|分流顏色|部門樹木編號|TMCP樹木編號|樹高|樹冠闊度)$/i;

function isSpeciesValueToken(str) {
  const s = String(str || '').trim();
  if (!s) return false;
  if (SPECIES_LABEL_TOKEN.test(s)) return false;
  if (/[A-Z]{2,}\d*-T\d+/i.test(s)) return false;
  if (/^\d+(?:\.\d+)?$/.test(s)) return false;
  if (/^20種需特別注意/.test(s)) return false;
  if (!/[A-Za-z\u00C0-\u024F\u4e00-\u9fff]/.test(s) && !/^[x\u00D7]$/i.test(s)) return false;
  return true;
}

function isPlausibleSpeciesName(value) {
  const v = normalizeSpeciesForCompare(value);
  if (!v || v.length < 3 || v.length > 80) return false;
  if (/[A-Z]{2,}\d*-T\d+/i.test(v)) return false;
  if (
    /\b(Large|Tree|Triage|Height|Crown|Common|requiring|Officer|Location|Department|Species|Inspection|Aggregated)\b/i.test(
      v
    )
  ) {
    return false;
  }
  if (!/[A-Za-z]{3,}/.test(v)) return false;
  return true;
}

function findTreeSpeciesLabel(items) {
  const combined = findLabel(items, [/^Tree\s*Species$/i, /Tree\s+Species/i]);
  if (combined) return combined;

  const speciesWord = items.find((it) => /^Species$/i.test(it.str));
  if (speciesWord) {
    const treeWord = items.find(
      (it) =>
        /^Tree$/i.test(it.str) &&
        Math.abs(it.y - speciesWord.y) <= 8 &&
        speciesWord.x - it.x > 0 &&
        speciesWord.x - it.x < 50
    );
    if (treeWord) return { str: 'Tree Species', x: treeWord.x, y: treeWord.y };
  }

  return findLabel(items, [/^樹種$/]);
}

/**
 * Coordinate extraction: value to the right of Tree Species / 樹種 on page 1.
 * Stops before the Triage Colour column so Orange / Tree ID / location / officer
 * are not captured. Handles split "Tree"+"Species" labels and a single
 * "Michelia x alba" item or separate tokens.
 */
export function extractTreeSpeciesFromItems(items) {
  const label = findTreeSpeciesLabel(items);
  if (!label) return '';
  const triageLabel = findLabel(items, [/^Triage/i, /^分流顏色/, /^Colou?r$/i]);
  let maxX = label.x + 200;
  if (triageLabel && triageLabel.x > label.x) maxX = Math.min(maxX, triageLabel.x - 2);
  const val = textRightOf(items, label, {
    maxDy: 12,
    minDx: 4,
    maxX,
    allow: (it) => isSpeciesValueToken(it.str),
  });
  return normalizeSpeciesForCompare(val);
}

/**
 * Flat-text fallback for Tree Species.
 * Handles label-then-value (including 樹種 between label and name, and
 * stopping before "Large Tree") and value-then-label (pdf.js order).
 * Ignores the footnote "20 Common Tree Species requiring special attention".
 */
export function extractTreeSpeciesFromFlatText(text) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  const tokens = clean.split(/\s+/).filter(Boolean);

  const stopWord = new Set([
    'tree', 'species', 'triage', 'colour', 'color', 'height', 'crown', 'spread',
    'large', 'dept', 'dept.', 'id', 'tmcp', 'location', 'inspection', 'officer',
    'aggregated', 'dbh', 'no', 'no.', 'of', 'trunk', 'trunks', 'trunk(s)',
    'status', 'black', 'red', 'orange', 'yellow', 'nil', 'information',
    'department', 'common', 'requiring', 'special', 'attention',
  ]);

  const take = (start, direction) => {
    const out = [];
    for (let i = start; i >= 0 && i < tokens.length; i += direction) {
      const t = tokens[i].replace(/[(),:]+/g, '');
      if (!t) break;
      if (/[\u4e00-\u9fff]/.test(t) && !/[A-Za-z]/.test(t)) break;
      if (stopWord.has(t.toLowerCase())) break;
      if (/[A-Z]{2,}\d*-T\d+/i.test(t)) break;
      if (/^\d+(?:\.\d+)?$/.test(t)) break;
      if (
        !/[A-Za-z\u00C0-\u024F]/.test(t) &&
        !/^[x\u00D7]$/i.test(t) &&
        !/^(var\.|subsp\.|ssp\.|cv\.|f\.|sp\.)$/i.test(t)
      ) {
        break;
      }
      if (direction === 1) out.push(tokens[i]);
      else out.unshift(tokens[i]);
      if (out.length >= 6) break;
    }
    const s = normalizeSpeciesForCompare(out.join(' '));
    return isPlausibleSpeciesName(s) ? s : '';
  };

  const around = (labelIdx, labelLen) => take(labelIdx + labelLen, 1) || take(labelIdx - 1, -1);

  for (let i = 0; i < tokens.length; i++) {
    if (/^Tree$/i.test(tokens[i]) && tokens[i + 1] && /^Species$/i.test(tokens[i + 1])) {
      const prev = tokens[i - 1] || '';
      const prev2 = tokens[i - 2] || '';
      if (/^Common$/i.test(prev) || (/^\d+$/.test(prev2) && /^Common$/i.test(prev))) continue;
      const got = around(i, 2);
      if (got) return got;
    }
    if (/^樹種$/.test(tokens[i])) {
      const got = around(i, 1);
      if (got) return got;
    }
  }
  return '';
}

/**
 * Flat-text fallbacks for Date / Time / Last Inspection Date / Officer / File Ref.
 * Handles BOTH orders: label then 27/12/2025 09 30, AND 27/12/2025 09 30 then label.
 * Does not treat Last Inspection Date as the inspection date, or
 * Inspection Time Spent / Frequency as the time.
 */
export function extractInspectionFieldsFromFlatText(text) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  let date = '';
  let time = '';
  let last_insp_date = '';
  let officer = '';
  let file_ref = '';

  // Value then label (pdf.js-style or compact)
  let m = clean.match(
    /(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{1,2})[:\s]+(\d{2}))?\s+(?:Date and Time of Inspection|巡查日期及時間)/i
  );
  if (m) {
    date = m[1];
    if (m[2] != null && isValidHourMinute(m[2], m[3])) time = padTime(m[2], m[3]);
  }

  // Label then date, without jumping over "Last Inspection Date"
  if (!date) {
    m = clean.match(
      /Date and Time of Inspection(?:\s*巡查日期及時間)?\s+(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{1,2})[:\s]+(\d{2}))?/i
    );
    if (m) {
      date = m[1];
      if (m[2] != null && isValidHourMinute(m[2], m[3])) time = padTime(m[2], m[3]);
    }
  }
  if (!date) {
    m = clean.match(
      /巡查日期及時間\s+(\d{2}\/\d{2}\/\d{4})(?:\s+(\d{1,2})[:\s]+(\d{2}))?/i
    );
    if (m) {
      date = m[1];
      if (m[2] != null && isValidHourMinute(m[2], m[3])) time = padTime(m[2], m[3]);
    }
  }

  // Last Inspection Date (label then value, or value then label)
  m = clean.match(/Last Inspection Date(?:\s*上次巡查日期)?\s+(\d{2}\/\d{2}\/\d{4})/i)
    || clean.match(/上次巡查日期\s+(\d{2}\/\d{2}\/\d{4})/)
    || clean.match(/(\d{2}\/\d{2}\/\d{4})\s+(?:Last Inspection Date|上次巡查日期)/i);
  if (m) last_insp_date = m[1];

  // If the two dates collided (same token captured twice), try the other dd/mm/yyyy
  if (date && last_insp_date && date === last_insp_date) {
    const all = [...clean.matchAll(/\b(\d{2}\/\d{2}\/\d{4})\b/g)].map((x) => x[1]);
    const other = all.find((d) => d !== date);
    if (other) last_insp_date = other;
  }

  // Time from the (hr)(min) boxes — do not use "0.5 hr" or "12 months"
  if (!time) {
    const timePatterns = [
      /\(hr\)\s+(\d{1,2})\s+(\d{2})\s+\(min\)/i,
      /(\d{1,2})\s+\(hr\)\s+(\d{1,2})\s+\(min\)/i,
      /\(hr\)\s+(\d{1,2})\s+\(min\)\s+(\d{2})/i,
      /(\d{1,2})\s+(\d{2})\s+\(hr\)\s+\(min\)/i,
    ];
    for (const re of timePatterns) {
      m = clean.match(re);
      if (m && isValidHourMinute(m[1], m[2])) {
        time = padTime(m[1], m[2]);
        break;
      }
    }
  }

  // Compact "27/12/2025 09 30" / "27/12/2025 09:30" near the inspection date
  if (!time && date) {
    const re = new RegExp(
      `${date.replace(/\//g, '\\/')}\\s+(\\d{1,2})[:\\s]+(\\d{2})(?!\\d)`
    );
    m = clean.match(re);
    if (m && isValidHourMinute(m[1], m[2])) time = padTime(m[1], m[2]);
  }

  officer = officerFromFlatText(clean);

  m = clean.match(/File Ref\.?\s*檔案編號\s+([A-Z0-9][A-Z0-9\-]+)/i)
    || clean.match(/File Ref\.?[^\w]*([A-Z][A-Z0-9\-]{4,})/i)
    || clean.match(/([A-Z][A-Z0-9\-]{6,})\s+File Ref/i);
  if (m) file_ref = m[1];

  return { date, time, last_insp_date, officer, file_ref };
}

function officerFromFlatText(clean) {
  let m = clean.match(
    /Inspection Officer(?:\s*巡查人員)?\s+([A-Za-z][A-Za-z0-9.\-']+(?:\s+[A-Za-z][A-Za-z0-9.\-']+){0,4})\s+(?:Post|職位)/i
  );
  if (m) return m[1].trim();

  const idx = clean.search(/Inspection Officer/i);
  if (idx > 0) {
    const before = clean.slice(Math.max(0, idx - 80), idx).trim();
    const tokens = before.split(/\s+/);
    const nameToks = [];
    const stop = /^(Department|Agency|機構|部門|Housing|Project|Contract|No\.?|工程|合約編號?|General|Information|基本資料)$/i;
    for (let i = tokens.length - 1; i >= 0; i--) {
      if (stop.test(tokens[i]) || !/^[A-Za-z][A-Za-z0-9.\-']*$/.test(tokens[i])) break;
      nameToks.unshift(tokens[i]);
      if (nameToks.length >= 5) break;
    }
    if (nameToks.length) return nameToks.join(' ');
  }
  return '';
}

export function extractInspectionFieldsFromItems(items, flat = null) {
  const text = flat ?? items.map((i) => i.str).join(' ');
  const dateLabel = findLabel(items, [/Date and Time of Inspection/i, /巡查日期及時間/]);
  const lastLabel = findLabel(items, [/^Last Inspection Date/i, /上次巡查日期/]);
  const hrLabel = findLabel(items, [/^\(hr\)$/i]);
  const minLabel = findLabel(items, [/^\(min\)$/i]);

  let date = nearestDate(items, dateLabel, {
    maxX: lastLabel ? lastLabel.x - 4 : Infinity,
  });
  let last_insp_date = nearestDate(items, lastLabel, {
    minX: lastLabel ? lastLabel.x + 2 : -Infinity,
  });

  let time = '';
  const hour = nearestTimePart(items, hrLabel, 23);
  const minute = nearestTimePart(items, minLabel, 59);
  if (hour != null && minute != null && isValidHourMinute(hour, minute)) {
    time = padTime(hour, minute);
  }
  if (!time) time = timeRightOfDate(items, date, lastLabel);

  let officer = officerFromItems(items);
  let file_ref = fileRefFromItems(items);

  const fb = extractInspectionFieldsFromFlatText(text);
  if (!date) date = fb.date;
  if (!time) time = fb.time;
  if (!last_insp_date) last_insp_date = fb.last_insp_date;
  if (!officer) officer = fb.officer;
  if (!file_ref) file_ref = fb.file_ref;

  return { date, time, last_insp_date, officer, file_ref };
}

function extractTreeId(items, flat, filename = '') {
  let treeId = '';
  const filenameMatch = String(filename).match(/([A-Z0-9]+-T\d+)/i);
  if (filenameMatch) treeId = filenameMatch[1].toUpperCase();

  if (!treeId) {
    const dept = findLabel(items, [/^Dept\.?\s*Tree ID/i, /部門樹木編號/]);
    if (dept) {
      const nearby = items
        .filter((it) => /[A-Z]{2,}\d*-T\d+/i.test(it.str) && Math.abs(it.y - dept.y) <= 25)
        .sort((a, b) => Math.hypot(a.x - dept.x, a.y - dept.y) - Math.hypot(b.x - dept.x, b.y - dept.y));
      if (nearby[0]) treeId = nearby[0].str.match(/[A-Z]{2,}\d*-T\d+/i)[0].toUpperCase();
    }
  }

  if (!treeId) {
    const m = flat.match(/\b([A-Z]{2,}\d*-T\d{3,})\b/i);
    if (m) treeId = m[1].toUpperCase();
  }
  return treeId;
}

/**
 * Text fallbacks for when coordinates are missing (e.g. odd PDF producers).
 * Handles both pdf.js order (value before label) and pdftotext -layout
 * (labels then three values).
 */
export function extractMetricsFromFlatText(text, filename = '') {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  let height = 0;
  let spread = 0;
  let dbh = 0;

  // Layout row: labels then 18 6 1
  let m = clean.match(
    /Tree Height\s*\(m\)\s*Crown Spread\s*\(m\)\s*No\.\s*of Trunk\s*\(s\)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+)/i
  );
  if (m) {
    height = parseFloat(m[1]);
    spread = parseFloat(m[2]);
  }

  // pdf.js order: 18 Tree Height(m) ... 6 Crown Spread(m)
  if (!height) {
    m = clean.match(/(\d+(?:\.\d+)?)\s*Tree Height/i);
    if (m) height = parseFloat(m[1]);
  }
  if (!height) {
    m = clean.match(/Tree Height[^\d]{0,40}?(\d+(?:\.\d+)?)/i);
    // Avoid capturing Crown Spread's following digits when labels are adjacent:
    // only accept if the match window does not contain "Crown Spread" before the number
    if (m) {
      const between = clean.slice(m.index, m.index + m[0].length);
      if (!/Crown Spread/i.test(between)) height = parseFloat(m[1]);
    }
  }

  if (!spread) {
    m = clean.match(/(\d+(?:\.\d+)?)\s*Crown Spread/i);
    if (m) spread = parseFloat(m[1]);
  }
  if (!spread) {
    // Do NOT use Crown Spread[^\d]*(\d+) — that grabs Height's 18 when labels precede values.
    m = clean.match(/Crown Spread\s*\(m\)[^\d]{0,80}?No\.\s*of Trunk[^\d]{0,40}?(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)/i);
    // weaker: number immediately after Chinese label row is unreliable; skip
  }

  // Aggregated DBH: prefer value immediately after label; avoid "1 Aggregated" trunk index
  m = clean.match(/Aggregated DBH\s*\(mm\)\s*(\d{2,4})\b/i);
  if (m) dbh = parseFloat(m[1]);
  if (!dbh) {
    m = clean.match(/\b(\d{2,4})\s+Aggregated DBH/i);
    if (m) dbh = parseFloat(m[1]);
  }
  if (!dbh) {
    m = clean.match(/總胸徑[^\d]{0,20}(\d{2,4})/);
    if (m) dbh = parseFloat(m[1]);
  }

  const treeId = extractTreeId([], clean, filename);
  const insp = extractInspectionFieldsFromFlatText(clean);
  const triage = extractTriageColourFromFlatText(clean);
  const species = extractTreeSpeciesFromFlatText(clean);
  return { treeId, height, spread, dbh, triage, species, ...insp };
}

export function extractMetricsFromItems(items, filename = '') {
  const flat = items.map((i) => i.str).join(' ');

  const heightLabel = findLabel(items, [/^Tree Height/i, /^樹高/]);
  const spreadLabel = findLabel(items, [/^Crown Spread/i, /^樹冠闊度/]);
  const aggLabel = findLabel(items, [/^Aggregated DBH/i, /^總胸徑/]);

  let height = nearestNumber(items, heightLabel, { maxDy: 18, maxDx: 160, minVal: 0.5, maxVal: 80 });
  let spread = nearestNumber(items, spreadLabel, { maxDy: 18, maxDx: 160, minVal: 0.5, maxVal: 80 });
  let dbh = nearestNumber(items, aggLabel, { maxDy: 22, maxDx: 160, minVal: 20, maxVal: 5000 });

  let triage = extractTriageColourFromItems(items);
  let species = extractTreeSpeciesFromItems(items);

  // Fall back to flat-text rules if coordinates miss
  const fb = extractMetricsFromFlatText(flat, filename);
  if (!height) height = fb.height;
  if (!spread) spread = fb.spread;
  if (!dbh) dbh = fb.dbh;
  if (!triage) triage = fb.triage;
  if (!species) species = fb.species;

  const insp = extractInspectionFieldsFromItems(items, flat);
  const treeId = extractTreeId(items, flat, filename);
  return { treeId, height, spread, dbh, triage, species, ...insp, flat };
}

/**
 * Target Assessment / Risk Categorisation / Mitigation / Notes / overall ratings.
 * Coordinate-based extraction for DEVB TMCP Form 2 (Sep 2023 / JasperReports).
 * Counts are not fixed (0–5 targets, 0–3 risk/mitigation rows).
 */

function collapseWs(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function findItem(items, patterns) {
  for (const p of patterns) {
    const re = typeof p === 'string' ? new RegExp(p, 'i') : p;
    const hit = items.find((it) => re.test(it.str));
    if (hit) return hit;
  }
  return null;
}

function findInPages(pages, patterns) {
  for (const p of pages || []) {
    const hit = findItem(p.items || [], patterns);
    if (hit) return { ...hit, page: p.page, pageItems: p.items || [] };
  }
  return null;
}

function columnBounds(headers, rightX) {
  const xs = headers
    .filter(Boolean)
    .map((h) => h.x)
    .sort((a, b) => a - b)
    .filter((x, i, arr) => i === 0 || x - arr[i - 1] > 8);
  return xs.map((x, i) => ({
    x,
    left: i === 0 ? x - 30 : (xs[i - 1] + x) / 2,
    right: i === xs.length - 1 ? rightX : (x + xs[i + 1]) / 2,
  }));
}

function itemMidX(it) {
  return it.x + (Number(it.w) || 0) / 2;
}

function itemsInXRange(items, left, right) {
  return items.filter((it) => {
    const mid = itemMidX(it);
    return mid >= left && mid < right;
  });
}

function joinVisual(items) {
  return collapseWs(
    [...items]
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((it) => it.str)
      .join(' ')
  );
}

function isPageFooter(it) {
  return /^A4-\d+$/i.test(it.str) || /DEVB TMCP Form/i.test(it.str) || it.y < 25;
}

function sectionItems(pageItems, topY, bottomY) {
  return pageItems.filter((it) => it.y < topY && it.y > bottomY && !isPageFooter(it));
}

function rowAnchors(items, col0, minY, maxY, maxRows) {
  const nums = items.filter((it) => {
    if (!/^[1-5]$/.test(it.str)) return false;
    const mid = itemMidX(it);
    if (mid < col0.left || mid >= col0.right) return false;
    if (it.y >= maxY || it.y <= minY) return false;
    return true;
  });
  nums.sort((a, b) => b.y - a.y);
  const limited = nums.slice(0, maxRows);
  return limited.map((a, i) => {
    const prev = limited[i - 1];
    const next = limited[i + 1];
    const top = prev ? (prev.y + a.y) / 2 : Math.min(maxY, a.y + 14);
    const bottom = next ? (next.y + a.y) / 2 : Math.max(minY, a.y - 14);
    return { no: a.str, y: a.y, top, bottom };
  });
}

function cellsForRowClean(items, band, bounds) {
  const inBand = items.filter((it) => it.y < band.top && it.y > band.bottom);
  return bounds.map((b, idx) => {
    const bits = itemsInXRange(inBand, b.left, b.right).filter((it) => {
      if (idx === 0 && /^[1-5]$/.test(it.str)) return false;
      return true;
    });
    return joinVisual(bits);
  });
}

function headerYWindow(headerItems) {
  const ys = headerItems.filter(Boolean).map((h) => h.y);
  if (!ys.length) return { top: Infinity, bottom: -Infinity };
  return { top: Math.max(...ys) + 6, bottom: Math.min(...ys) - 22 };
}

export function extractTargetAssessmentSummary(pages) {
  const overall = extractOverallRatings(pages);
  return {
    targets: extractTargetAssessmentRows(pages),
    risks: extractRiskCategorisationRows(pages),
    mitigations: extractMitigationRows(pages),
    notes: extractNotes(pages),
    overallTreeRisk: overall.tree,
    overallResidualRisk: overall.residual,
    nextInspectionDate: extractNextInspectionDate(pages),
  };
}

function extractTargetAssessmentRows(pages) {
  const title = findInPages(pages, [/Target Assessment/i, /目標物評估/]);
  if (!title) return [];
  const items = title.pageItems;
  const stop = findItem(items, [/Site Conditions/i, /場地狀況/]);
  const bottomY = stop ? stop.y : 30;
  const region = sectionItems(items, title.y - 1, bottomY);
  const hNo = findItem(region, [/^Target No\.?$/i, /目標物編號/]);
  const hDesc = findItem(region, [/Target Description/i, /目標物的描述/]);
  const hZone = findItem(region, [/^Target Zone$/i, /目標物範圍/]);
  const hOcc = findItem(region, [/Occupancy rate/i, /^佔用率$/]);
  const hRemove = findItem(region, [/Remove target/i, /可否移除目標物/]);
  const hRestrict = findItem(region, [/^Restrict$/i, /^usage\?$/i, /可否限制使用/]);
  const headers = [hNo, hDesc, hZone, hOcc, hRemove, hRestrict];
  if (headers.filter(Boolean).length < 4) return [];
  const bounds = columnBounds(headers, 595);
  const hy = headerYWindow(headers);
  const anchors = rowAnchors(region, bounds[0], bottomY, hy.bottom, 5);
  return anchors
    .map((band) => {
      const cells = cellsForRowClean(region, band, bounds);
      const row = {
        no: band.no,
        description: cells[1] || '',
        zone: cells[2] || '',
        occupancy: cells[3] || '',
        remove: cells[4] || '',
        restrict: cells[5] || '',
      };
      const filled = row.description || row.zone || row.occupancy || row.remove || row.restrict;
      return filled ? row : null;
    })
    .filter(Boolean);
}

function extractRiskCategorisationRows(pages) {
  const title = findInPages(pages, [/Risk Categorisation/i, /風險類別/]);
  if (!title) return [];
  const items = title.pageItems;
  const stop = findItem(items, [
    /^\* For tree obtained/i,
    /當風險評級組合的結果/,
    /^Matrix 1:/i,
  ]);
  const bottomY = stop ? stop.y : 30;
  const region = sectionItems(items, title.y - 1, bottomY);
  const hNo = findItem(region, [/^Target No\.?$/i, /目標物編號/]);
  const hPart = findItem(region, [/^Tree Part$/i, /^樹木部分$/]);
  const hCond = findItem(region, [/Condition\(s\) of Concern/i, /關注狀況/]);
  const hSize = findItem(region, [/^Part Size$/i, /部位大小/]);
  const hFall = findItem(region, [/^Fall Distance$/i, /下墜距離/]);
  const hFail = findItem(region, [/^Failure$/i, /^倒塌$/]);
  const hImpact = findItem(region, [/^Impact$/i, /^影響$/]);
  const hFI = findItem(region, [/Failure and Impact/i, /倒塌並影響/]);
  const hCons = findItem(region, [/^Consequences$/i, /^後果$/]);
  const hRisk = findItem(region, [/^Risk rating$/i, /^風險評級$/]);
  const headers = [hNo, hPart, hCond, hSize, hFall, hFail, hImpact, hFI, hCons, hRisk];
  if (headers.filter(Boolean).length < 8) return [];
  const bounds = columnBounds(headers, 595);
  const hy = headerYWindow(headers);
  // Subheaders such as "(Matrix 1 :" sit below the main header row; keep data below them.
  const headerBlockBottom = Math.min(hy.bottom, ...region.filter((it) => it.y < hy.top && it.y > (stop ? stop.y : 30) && /Matrix 1|可能性組合|Likelihood matrix/i.test(it.str)).map((it) => it.y - 2), hy.bottom);
  const anchors = rowAnchors(region, bounds[0], bottomY, headerBlockBottom, 3);
  return anchors
    .map((band) => {
      const cells = cellsForRowClean(region, band, bounds);
      const row = {
        no: band.no,
        treePart: cells[1] || '',
        condition: cells[2] || '',
        partSize: cells[3] || '',
        fallDistance: cells[4] || '',
        failure: cells[5] || '',
        impact: cells[6] || '',
        failureAndImpact: cells[7] || '',
        consequences: cells[8] || '',
        riskRating: cells[9] || '',
      };
      const filled = row.treePart || row.condition || row.partSize || row.failure;
      return filled ? row : null;
    })
    .filter(Boolean);
}

function extractMitigationRows(pages) {
  const title = findInPages(pages, [/Mitigation Measures\s*緩減措施/i]);
  if (!title) return [];
  const items = title.pageItems;
  const stop = findItem(items, [
    /^\*The level of "Residual Risk"/i,
    /當執行針對/,
    /Notes, explanations/i,
    /supplmentary Information/i,
    /說明、註解、描述及補充資料/,
  ]);
  const bottomY = stop ? stop.y : 30;
  const region = sectionItems(items, title.y - 1, bottomY);
  const hNo = findItem(region, [/^Target No\.?$/i, /目標物編號/]);
  const hPart = findItem(region, [/^Tree Part$/i, /^樹木部分$/]);
  const hMeas = findItem(region, [/^Mitigation Measures$/i, /^緩減措施$/]);
  const hDate = findItem(region, [/Anticipated Completion/i, /預算完成日期/, /^Date$/]);
  const hRes = findItem(region, [/Residual Risk/i, /剩餘風險/]);
  const headers = [hNo, hPart, hMeas, hDate, hRes];
  if (headers.filter(Boolean).length < 4) return [];
  const bounds = columnBounds(headers, 595);
  const hy = headerYWindow(headers);
  const anchors = rowAnchors(region, bounds[0], bottomY, hy.bottom, 3);
  return anchors
    .map((band) => {
      const cells = cellsForRowClean(region, band, bounds);
      const row = {
        no: band.no,
        treePart: cells[1] || '',
        measures: cells[2] || '',
        completionDate: cells[3] || '',
        residualRisk: cells[4] || '',
      };
      const filled = row.treePart || row.measures || row.completionDate || row.residualRisk;
      return filled ? row : null;
    })
    .filter(Boolean);
}

function extractNotes(pages) {
  const title = findInPages(pages, [
    /supplmentary Information/i,
    /Notes, explanations/i,
    /說明、註解、描述及補充資料/,
  ]);
  if (!title) return '';
  const stop = findItem(title.pageItems, [
    /^Advanced assessment$/i,
    /Overall tree risk/i,
    /進一步檢查/,
    /綜合樹木風險/,
  ]);
  const bottomY = stop ? stop.y : 30;
  const bits = title.pageItems.filter(
    (it) => it.y < title.y - 2 && it.y > bottomY && !isPageFooter(it)
  );
  return joinVisual(bits);
}

const OVERALL_RATING_RE = /^(Low|Moderate|High|Extreme|低|中|高|極高)$/i;

function extractOverallRatings(pages) {
  const treeLbl = findInPages(pages, [/^Overall tree risk$/i, /綜合樹木風險/]);
  const residualLbl = treeLbl
    ? findItem(treeLbl.pageItems, [/^Overall residual risk$/i, /綜合剩餘風險/])
    : findInPages(pages, [/^Overall residual risk$/i, /綜合剩餘風險/]);
  if (!treeLbl && !residualLbl) return { tree: '', residual: '' };
  const pageItems = treeLbl?.pageItems || residualLbl.pageItems;
  const label = treeLbl || residualLbl;
  const stop = findItem(pageItems, [/Inspection limitations/i, /檢查限制/, /Next inspection date/i, /下次檢查日期/]);
  const bottomY = stop ? stop.y : label.y - 80;
  const splitX = residualLbl && treeLbl ? (treeLbl.x + residualLbl.x) / 2 : 80;
  const maxX = 210;
  const vals = pageItems.filter(
    (it) =>
      OVERALL_RATING_RE.test(it.str) &&
      it.y < (label.y - 4) &&
      it.y > bottomY &&
      it.x < maxX
  );
  vals.sort((a, b) => a.x - b.x);
  let tree = '';
  let residual = '';
  for (const v of vals) {
    if (v.x + (v.w || 0) / 2 < splitX) tree = tree || collapseWs(v.str);
    else residual = residual || collapseWs(v.str);
  }
  if (!tree && vals[0]) tree = collapseWs(vals[0].str);
  if (!residual && vals[1]) residual = collapseWs(vals[1].str);
  return { tree, residual };
}

function extractNextInspectionDate(pages) {
  const label = findInPages(pages, [/Next inspection date/i, /下次檢查日期/]);
  if (!label) return '';
  const cands = label.pageItems.filter((it) => {
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(it.str)) return false;
    if (it.y >= label.y) return false;
    if (it.y < label.y - 60) return false;
    return true;
  });
  cands.sort((a, b) => {
    const da = Math.hypot(Math.max(0, label.x - a.x), label.y - a.y);
    const db = Math.hypot(Math.max(0, label.x - b.x), label.y - b.y);
    return da - db;
  });
  return cands[0] ? cands[0].str : '';
}



/**
 * Checked checkbox items (☑) and photo-page captions from Form 2 PDFs.
 * JasperReports Form 2 emits Unicode ☑ / ☐ in the text layer (not AcroForm widgets).
 * Photo captions sit on Attached Information pages (bottom-left text until Declaration).
 */

const CHECKED_MARKS = new Set(['☑', '✔', '✓', '⚫']);
const UNCHECKED_MARKS = new Set(['☐', '⬜', '◻', '⚪', '○']);

const CHECKED_SECTION_PATTERNS = [
  { re: /Tree Status|樹木類別/i, name: 'Tree Status 樹木類別' },
  { re: /Location Type|地點類別/i, name: 'Location Type 地點類別' },
  { re: /Site Conditions|場地狀況/i, name: 'Site Conditions 場地狀況' },
  { re: /Site changes|場地改變/i, name: 'Site changes 場地改變' },
  { re: /Soil conditions|土壤情況/i, name: 'Soil conditions 土壤情況' },
  { re: /Pruning History|修剪歷史/i, name: 'Pruning History 修剪歷史' },
  { re: /Branch Conditions|樹枝狀況/i, name: 'Branch Conditions 樹枝狀況' },
  { re: /Trunk Conditions|主幹狀況/i, name: 'Trunk Conditions 主幹狀況' },
  { re: /Root Conditions|根部狀況/i, name: 'Root Conditions 根部狀況' },
  { re: /Other observations|其他觀察/i, name: 'Other observations 其他觀察' },
  { re: /Inspection limitations|檢查限制/i, name: 'Inspection limitations 檢查限制' },
  { re: /Tree vigor|茁壯程[度度]/i, name: 'Tree vigor 茁壯程度' },
  { re: /^Lean\s*傾斜/i, name: 'Lean 傾斜' },
  { re: /Soil crack|土壤裂縫/i, name: 'Soil crack or crack behind lean' },
  { re: /Restriction within dripline|滴水線範圍內有限制/i, name: 'Restriction within dripline 滴水線範圍內有限制' },
  { re: /Tree failure record|樹木倒塌記錄/i, name: 'Tree failure record 樹木倒塌記錄' },
  { re: /Brown Root Rot disease record|褐根病記錄/i, name: 'Brown Root Rot disease record 褐根病記錄' },
  { re: /Wind exposure|受風情況/i, name: 'Wind exposure 受風情況' },
  { re: /Wildlife or nesting/i, name: 'Wildlife or nesting site 野生動物或鳥巢' },
  { re: /Cable or brace|鋼索或支架/i, name: 'Cable or brace 鋼索或支架' },
  { re: /Crown density|樹冠密度/i, name: 'Crown density 樹冠密度' },
  { re: /Live crown ratio|活冠比/i, name: 'Live crown ratio 活冠比' },
  { re: /^Crown load|樹冠負荷/i, name: 'Crown load 樹冠負荷' },
  { re: /^Foliage|葉片$/i, name: 'Foliage 葉片' },
  { re: /Leaf size|葉片大小/i, name: 'Leaf size 葉片大小' },
  { re: /Dieback twigs|枯枝/i, name: 'Dieback twigs 枯枝' },
  { re: /Advanced assessment|進一步檢查/i, name: 'Advanced assessment 進一步檢查' },
];

function isCheckboxMark(str) {
  const s = String(str || '').trim();
  return CHECKED_MARKS.has(s) || UNCHECKED_MARKS.has(s);
}

function isCheckedMark(str) {
  return CHECKED_MARKS.has(String(str || '').trim());
}

function collapseLabelWs(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function findCheckedSectionHeaders(items) {
  const headers = [];
  for (const it of items || []) {
    const s = collapseLabelWs(it.str);
    for (const pat of CHECKED_SECTION_PATTERNS) {
      if (pat.re.test(s)) {
        headers.push({ x: it.x, y: it.y, name: pat.name, raw: s });
        break;
      }
    }
  }
  return headers;
}

function labelForCheckedBox(items, boxes, box) {
  const sameBand = boxes
    .filter((b) => b !== box && Math.abs(b.y - box.y) < 10 && b.x > box.x + 2)
    .sort((a, b) => a.x - b.x);
  const rightLimit = sameBand.length ? sameBand[0].x - 2 : box.x + 300;

  const closerToThis = (it) => {
    const d = Math.abs(it.y - box.y);
    for (const b of boxes) {
      if (b === box) continue;
      if (Math.abs(it.y - b.y) + 0.05 < d && it.x > b.x - 5 && it.x < b.x + 280) return false;
    }
    return true;
  };

  const enParts = items
    .filter((it) =>
      !isCheckboxMark(it.str) &&
      !/Angle from vertical|傾斜角度/i.test(it.str) &&
      it.x > box.x + 2 &&
      it.x < rightLimit &&
      Math.abs(it.y - box.y) <= 5 &&
      closerToThis(it)
    )
    .sort((a, b) => a.x - b.x);

  const enLeft = enParts[0]?.x ?? box.x + 8;
  const enRight = enParts.length ? Math.max(...enParts.map((p) => p.x + (p.w || 0))) : rightLimit;

  const zhParts = items
    .filter((it) =>
      !isCheckboxMark(it.str) &&
      !/Angle from vertical|傾斜角度/i.test(it.str) &&
      it.x > box.x + 2 &&
      it.x < rightLimit &&
      it.x <= enRight + 40 &&
      it.x >= enLeft - 8 &&
      box.y - it.y > 2.5 &&
      box.y - it.y <= 11 &&
      closerToThis(it)
    )
    .sort((a, b) => a.x - b.x);

  const en = collapseLabelWs(enParts.map((p) => p.str).join(' '));
  const zh = collapseLabelWs(zhParts.map((p) => p.str).join(' '));
  if (en && zh) {
    // Avoid duplicating already-bilingual single-line labels
    if (en.includes(zh) || zh.includes(en)) return en.length >= zh.length ? en : zh;
    // If English line already ends with the Chinese text, keep English only
    if (en.endsWith(zh)) return en;
    return collapseLabelWs(`${en} ${zh}`);
  }
  return en || zh;
}

function assignSectionToBox(box, headersOnPage, currentSection) {
  // Same row: a row title may sit in the middle (e.g. Crown load beside Live crown ratio).
  // Prefer the rightmost header that is still to the left of this mark.
  const sameRowLeft = headersOnPage
    .filter((h) => Math.abs(h.y - box.y) <= 6 && h.x < box.x - 2)
    .sort((a, b) => b.x - a.x);
  if (sameRowLeft.length) return sameRowLeft[0].name;

  // Prefer the nearest header above. Options can sit a few points above their
  // title (e.g. Pruning History, Lean angle row above "Lean 傾斜").
  const above = headersOnPage
    .filter((h) => h.y >= box.y - 2)
    .sort((a, b) => (a.y - box.y) - (b.y - box.y));
  const below = headersOnPage
    .filter((h) => h.y < box.y - 2 && box.y - h.y <= 28)
    .sort((a, b) => (box.y - a.y) - (box.y - b.y));
  if (below.length && (!above.length || (box.y - below[0].y) < (above[0].y - box.y))) {
    return below[0].name;
  }
  if (above.length) return above[0].name;
  return currentSection || '';
}

function dedupeOptionMarks(boxes) {
  const out = [];
  for (const b of boxes || []) {
    const dup = out.some((o) => o.str === b.str && Math.abs(o.x - b.x) < 1.2 && Math.abs(o.y - b.y) < 1.2);
    if (!dup) out.push(b);
  }
  return out;
}

/**
 * Extract every checked (ticked) checkbox item from Form 2 pages.
 * @returns {Array<{page:number, section:string, label:string, x:number, y:number}>}
 */
export function extractCheckedItemsFromPages(pages) {
  const results = [];
  let currentSection = '';
  for (const p of pages || []) {
    const items = p.items || [];
    const headers = findCheckedSectionHeaders(items);
    // Advance currentSection for headers in reading order before boxes
    const boxes = dedupeOptionMarks(items.filter((it) => isCheckboxMark(it.str)));
    const checked = boxes.filter((it) => isCheckedMark(it.str));
    // Reading order: y desc, x asc
    const events = [
      ...headers.map((h) => ({ kind: 'header', y: h.y, x: h.x, header: h })),
      ...checked.map((b) => ({ kind: 'box', y: b.y, x: b.x, box: b })),
    ].sort((a, b) => b.y - a.y || a.x - b.x);

    for (const ev of events) {
      if (ev.kind === 'header') {
        currentSection = ev.header.name;
        continue;
      }
      const section = assignSectionToBox(ev.box, headers, currentSection);
      if (section) currentSection = section;
      const label = labelForCheckedBox(items, boxes, ev.box);
      if (!label) continue;
      results.push({
        page: p.page,
        section: section || '',
        label,
        x: ev.box.x,
        y: ev.box.y,
      });
    }
  }
  return results;
}

function isPhotoFooter(str) {
  return /^A4-\d+$/i.test(String(str || '').trim());
}

function isAttachedInfoMarker(str) {
  const s = String(str || '');
  return /Attached Information/i.test(s) || /附夾資料/.test(s);
}

function isDeclarationMarker(str) {
  const s = String(str || '').trim();
  return /^Declaration\b/i.test(s) || s === '聲明';
}

/**
 * Extract photo / attachment captions from Attached Information pages.
 * One entry per caption text item, in page order then top-to-bottom.
 * @returns {Array<{page:number, index:number, caption:string}>}
 */
export function extractPhotoCaptionsFromPages(pages) {
  const list = pages || [];
  let start = null;
  let end = null;
  for (const p of list) {
    if (start == null && (p.items || []).some((it) => isAttachedInfoMarker(it.str))) start = p.page;
    if ((p.items || []).some((it) => isDeclarationMarker(it.str))) {
      end = p.page;
      break;
    }
  }
  if (start == null) return [];
  const last = end != null ? end - 1 : list[list.length - 1]?.page;
  const captions = [];
  let index = 0;
  for (const p of list) {
    if (p.page < start || p.page > last) continue;
    const texts = (p.items || [])
      .filter((it) => {
        const s = collapseLabelWs(it.str);
        if (!s) return false;
        if (isPhotoFooter(s)) return false;
        if (isAttachedInfoMarker(s)) return false;
        if (isDeclarationMarker(s)) return false;
        if (isCheckboxMark(s)) return false;
        return true;
      })
      .sort((a, b) => b.y - a.y || a.x - b.x);
    for (const it of texts) {
      index += 1;
      captions.push({
        page: p.page,
        index,
        caption: collapseLabelWs(it.str),
      });
    }
  }
  return captions;
}

/**
 * Generic photo captions hidden when a Form 2 also has more specific captions.
 * Wholeview and "Whole view" are the same generic.
 */
const GENERIC_PHOTO_CAPTION_KEYS = new Set([
  'treelocationplan',
  'crowncondition',
  'trunkcondition',
  'rootcondition',
  'wholeview',
]);

function normalizePhotoCaptionKey(caption) {
  return String(caption ?? '')
    .trim()
    .toLowerCase()
    .replace(/[.,;:!?，。；：！？()（）[\]【】]/g, '')
    .replace(/[\s_\-–—]+/g, '');
}

export function isGenericPhotoCaption(caption) {
  return GENERIC_PHOTO_CAPTION_KEYS.has(normalizePhotoCaptionKey(caption));
}

function captionText(entry) {
  if (entry == null) return '';
  if (typeof entry === 'string') return entry;
  return entry.caption ?? '';
}

/**
 * Display/export filter for photo captions.
 * Drop generic captions (Tree location plan, Crown/Trunk/Root condition,
 * Whole view / Wholeview) when any non-generic caption exists.
 * If filtering would leave the list empty, keep the original list
 * (including generics). Returns a new array; does not mutate input.
 */
export function filterDisplayPhotoCaptions(captions) {
  const list = Array.isArray(captions) ? captions : [];
  const specific = list.filter((c) => !isGenericPhotoCaption(captionText(c)));
  if (specific.length) return specific.slice();
  return list.slice();
}


const HIDDEN_DISPLAY_CHECKED_SECTION_RE = /Site changes|場地改變|Soil conditions|土壤情況|Soil crack|土壤裂縫|Tree failure record|樹木倒塌記錄|Brown Root Rot|褐根病|Wildlife or nesting|野生動物或鳥巢|Cable or brace|鋼索或支架|Advanced assessment|進一步檢查|Inspection limitations|檢查限制/i;

function sectionIsTreeVigor(section) {
  return /Tree vigor|茁壯程[度度]/i.test(String(section || ''));
}

function sectionIsLean(section) {
  return /^Lean\s*傾斜/i.test(String(section || '').trim());
}

function sectionHidesDefaultNormal(section) {
  const s = String(section || '');
  return (
    sectionIsTreeVigor(s) ||
    /Wind exposure|受風情況/i.test(s) ||
    /Crown density|樹冠密度/i.test(s) ||
    /Crown load|樹冠負荷/i.test(s) ||
    /^Foliage\b|葉片$/i.test(s.trim()) ||
    /Leaf size|葉片大小/i.test(s)
  );
}

function optionIsNormal(label) {
  return /^normal\b/i.test(String(label || '').trim());
}

function optionIsLeanNone(label) {
  const s = String(label || '').trim();
  // "None 沒" / "None 沒有" — but not "Yes 有"
  if (/^yes\b/i.test(s)) return false;
  return /^none\b/i.test(s);
}

/**
 * User-facing checked-item filter (cards + Excel). Raw checkedItems stay complete.
 * - Hide entirely: Site changes, Soil conditions, Soil crack or crack behind lean,
 *   Tree failure record, Brown Root Rot disease record, Wildlife or nesting site,
 *   Cable or brace, Advanced assessment, Inspection limitations.
 * - Tree vigor, Wind exposure, Crown density, Crown load, Foliage, Leaf size:
 *   hide when the selected option is Normal.
 * - Lean: hide when the selected option is None／沒／沒有; show Yes and other non-None lean ticks.
 */
export function filterDisplayCheckedItems(items) {
  return (items || []).filter((it) => {
    const section = String(it?.section || '');
    const label = String(it?.label || '');
    if (HIDDEN_DISPLAY_CHECKED_SECTION_RE.test(section)) return false;
    if (sectionHidesDefaultNormal(section) && optionIsNormal(label)) return false;
    if (sectionIsLean(section) && optionIsLeanNone(label)) return false;
    return true;
  });
}

/** Combined helper for the 「已勾選項目＋相片說明」 tab. */
export function extractCheckedItemsAndPhotoCaptions(pages) {
  return {
    checkedItems: extractCheckedItemsFromPages(pages),
    photoCaptions: extractPhotoCaptionsFromPages(pages),
  };
}

/**
 * Browser / Node helper: read first page items via an already-configured pdfjsLib.
 * Also reads later pages for Target Assessment / Risk / Mitigation / Notes,
 * checked checkbox items, and photo-page captions.
 */
export async function extractForm2Metrics(pdfjsLib, data, filename = '') {
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const p = await pdf.getPage(i);
    const c = await p.getTextContent();
    pages.push({ page: i, items: itemsFromTextContent(c) });
  }
  const first = pages[0]?.items || [];
  const metrics = extractMetricsFromItems(first, filename);
  const assessment = extractTargetAssessmentSummary(pages);
  const checkedAndPhotos = extractCheckedItemsAndPhotoCaptions(pages);
  // Keep a multi-page flat string for callers that still need raw text elsewhere
  let fullText = (metrics.flat || '') + '\n';
  for (let i = 1; i < pages.length; i++) {
    fullText += pages[i].items.map((it) => it.str).join(' ') + '\n';
  }
  return { ...metrics, ...assessment, ...checkedAndPhotos, text: fullText, pageCount: pdf.numPages };
}

/** Same person may complete at most this many Form 2s per inspection date. */
export const DAILY_FORM2_LIMIT = 15;

const MISSING_TOKENS = new Set(['', 'unknown', '-', '—', '未能提取', '未提取到', 'n/a', 'na']);

/**
 * Light name normalize for grouping only: trim + collapse internal whitespace.
 * Comparison is exact after this; no fuzzy / case folding.
 */
export function normalizeOfficerName(name) {
  return String(name ?? '').trim().replace(/\s+/g, ' ');
}

function normalizeDateToken(date) {
  return String(date ?? '').trim();
}

function isMissingToken(value) {
  return MISSING_TOKENS.has(String(value ?? '').trim().toLowerCase());
}

/**
 * True when officer or inspection date is missing / unusable for a quota group.
 * Treats empty values and placeholders such as "Unknown" as missing.
 */
export function isMissingOfficerOrDate(officer, date) {
  return isMissingToken(normalizeOfficerName(officer)) || isMissingToken(normalizeDateToken(date));
}

/**
 * Quota group key: normalized Inspection Officer + inspection date
 * (Date and Time of Inspection), or null if either field is missing.
 */
export function dailyOfficerDateKey(officer, date) {
  const o = normalizeOfficerName(officer);
  const d = normalizeDateToken(date);
  if (isMissingToken(o) || isMissingToken(d)) return null;
  return `${o}||${d}`;
}

function compareDmy(a, b) {
  const pa = String(a).split('/');
  const pb = String(b).split('/');
  if (pa.length === 3 && pb.length === 3) {
    const ta = `${pa[2]}-${pa[1]}-${pa[0]}`;
    const tb = `${pb[2]}-${pb[1]}-${pb[0]}`;
    if (ta !== tb) return ta.localeCompare(tb);
  }
  return String(a).localeCompare(String(b));
}

function isUsableTreeId(value) {
  const s = String(value ?? '').trim();
  return Boolean(s) && !isMissingToken(s);
}

function recordTreeId(rec) {
  return rec?.treeId || rec?.tree_id || '';
}

function recordInspDate(rec) {
  return rec?.date || rec?.inspDate || '';
}

function recordFilename(rec) {
  return rec?.filename || '';
}

/**
 * Parse a Dept. Tree ID into a prefix (case-insensitive) and numeric part
 * after "-T" (or the trailing digit group).
 * e.g. OT-T0007 → { prefix: "ot", number: 7 }
 */
export function parseDeptTreeId(treeId) {
  const raw = String(treeId ?? '').trim();
  if (!isUsableTreeId(raw)) return null;
  const tagged = raw.match(/^(.*?)[-_]?T(\d+)\s*$/i);
  if (tagged) {
    return {
      prefix: tagged[1].replace(/[-_\s]+$/g, '').toLowerCase(),
      number: parseInt(tagged[2], 10),
      raw,
    };
  }
  const trailing = raw.match(/^(.*?)(\d+)\s*$/);
  if (trailing && trailing[2]) {
    return {
      prefix: trailing[1].replace(/[-_\s]+$/g, '').toLowerCase(),
      number: parseInt(trailing[2], 10),
      raw,
    };
  }
  return { prefix: raw.toLowerCase(), number: null, raw };
}

/**
 * Natural / numeric compare of two Dept. Tree ID strings.
 * Missing IDs sort last. Prefix is compared case-insensitively, then the
 * number after "-T" (so OT-T0007 < OT-T0009 < OT-T0015).
 */
export function compareDeptTreeIds(a, b) {
  const pa = parseDeptTreeId(a);
  const pb = parseDeptTreeId(b);
  if (!pa && !pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  const byPrefix = pa.prefix.localeCompare(pb.prefix, 'en', { sensitivity: 'base' });
  if (byPrefix) return byPrefix;
  if (pa.number != null && pb.number != null && pa.number !== pb.number) return pa.number - pb.number;
  if (pa.number != null && pb.number == null) return -1;
  if (pa.number == null && pb.number != null) return 1;
  return pa.raw.localeCompare(pb.raw, 'en', { sensitivity: 'base' });
}

function inspDateSortKey(date) {
  const s = String(date ?? '').trim();
  if (!s || isMissingToken(s)) return null;
  const parts = s.split('/');
  if (parts.length !== 3) return null;
  const [dd, mm, yyyy] = parts.map((x) => parseInt(x, 10));
  if (!Number.isInteger(yyyy) || !Number.isInteger(mm) || !Number.isInteger(dd)) return null;
  if (yyyy < 1000 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

/**
 * Compare two Form 2 records: Tree ID (natural), then inspection date
 * ascending (dd/mm/yyyy; missing dates last), then filename.
 */
export function compareForm2Records(a, b) {
  const byId = compareDeptTreeIds(recordTreeId(a), recordTreeId(b));
  if (byId) return byId;
  const da = inspDateSortKey(recordInspDate(a));
  const db = inspDateSortKey(recordInspDate(b));
  if (da && db && da !== db) return da < db ? -1 : 1;
  if (da && !db) return -1;
  if (!da && db) return 1;
  return recordFilename(a).localeCompare(recordFilename(b));
}

/** Return a new array of Form 2 records sorted by compareForm2Records. */
export function sortForm2Records(records) {
  return [...(records || [])].sort(compareForm2Records);
}

/** Trim + uppercase Tree ID key for matching across old/new/review. */
export function normalizeTreeIdKey(treeId) {
  return String(treeId ?? '').trim().toUpperCase();
}

function captionTextOf(c) {
  if (c == null) return '';
  if (typeof c === 'string') return c;
  return String(c.caption ?? c.text ?? '').trim();
}

function stringifyTargetRows(targets) {
  return (targets || [])
    .map((t) => [t?.no, t?.description, t?.zone, t?.occupancy, t?.remove, t?.restrict].map((x) => String(x ?? '').trim()).join('|'))
    .join('\n');
}

function stringifyRiskRows(risks) {
  return (risks || [])
    .map((r) => Object.values(r || {}).map((x) => String(x ?? '').trim()).join('|'))
    .join('\n');
}

function stringifyMitigationRows(mits) {
  return (mits || [])
    .map((m) => Object.values(m || {}).map((x) => String(x ?? '').trim()).join('|'))
    .join('\n');
}

function stringifyCaptions(captions) {
  return filterDisplayPhotoCaptions(captions || [])
    .map((c) => captionTextOf(c))
    .filter(Boolean)
    .join('\n');
}

function stringifyChecked(items) {
  return filterDisplayCheckedItems(items || [])
    .map((it) => `${String(it?.section || '').trim()}|${String(it?.label || '').trim()}`)
    .filter((s) => s !== '|')
    .join('\n');
}

/** Scalar / structured fields used for old-vs-new full-field compare. */
export const FORM2_COMPARE_FIELDS = [
  ['Tree ID', 'treeId'],
  ['樹種', 'species'],
  ['DBH (mm)', 'dbh'],
  ['樹高 (m)', 'height'],
  ['樹冠闊度 (m)', 'spread'],
  ['樹幹數目', 'trunks'],
  ['分流顏色', 'triage'],
  ['巡查日期', 'inspDate'],
  ['巡查時間', 'inspTime'],
  ['上次巡查日期', 'lastDate'],
  ['巡查人員', 'officer'],
  ['檔案編號', 'fileRef'],
  ['合約編號', 'contract'],
  ['巡查用時 (hr)', 'timeSpent'],
  ['巡查週期', 'frequency'],
  ['失敗可能性 Target 1', 'failure1'],
  ['失敗可能性 Target 2', 'failure2'],
  ['Failure and Impact Target 1', 'fi1'],
  ['Failure and Impact Target 2', 'fi2'],
  ['整體風險評級', 'overallRisk'],
  ['剩餘風險', 'residualRisk'],
  ['緩減措施（摘要）', 'mitigation'],
  ['下次檢查日期', 'nextInsp'],
  ['地點', 'location'],
  ['地區', 'district'],
  ['備註', 'notes'],
  ['目標物評估', '_targets'],
  ['風險類別', '_risks'],
  ['緩減措施表', '_mitigations'],
  ['已勾選項目', '_checked'],
  ['相片說明', '_captions'],
];

/** Resolve a compare-field value (including structured _* keys). */
export function form2CompareFieldValue(rec, key) {
  if (!rec) return '';
  if (key === '_targets') return stringifyTargetRows(rec.targets);
  if (key === '_risks') return stringifyRiskRows(rec.risks);
  if (key === '_mitigations') return stringifyMitigationRows(rec.mitigations);
  if (key === '_checked') return stringifyChecked(rec.checkedItems);
  if (key === '_captions') return stringifyCaptions(rec.photoCaptions);
  if (key === 'inspDate') return String(rec.inspDate || rec.date || '').trim();
  if (key === 'inspTime') return String(rec.inspTime || rec.time || '').trim();
  if (key === 'lastDate') return String(rec.lastDate || rec.last_insp_date || '').trim();
  if (key === 'fileRef') return String(rec.fileRef || rec.file_ref || '').trim();
  if (key === 'overallRisk') return String(rec.overallRisk || rec.overallTreeRisk || '').trim();
  if (key === 'residualRisk') return String(rec.residualRisk || rec.overallResidualRisk || '').trim();
  if (key === 'nextInsp') return String(rec.nextInsp || rec.nextInspectionDate || '').trim();
  if (key === 'notes') return String(rec.notes || rec.notesFull || '').trim();
  return String(rec[key] ?? '').trim();
}

/** True when two field values differ (species uses scientific-name match). */
export function form2FieldValuesDiffer(key, aVal, bVal) {
  const va = String(aVal ?? '').trim();
  const vb = String(bVal ?? '').trim();
  if (key === 'species') return !speciesScientificNamesMatch(va, vb);
  return va !== vb;
}

/**
 * Count differing fields between two Form 2 records.
 * @returns {{diffCount: number, sameCount: number, diffs: Array<{label:string,key:string,old:string,new:string}>}}
 */
export function countForm2FieldDiffs(oldRec, newRec, fields = FORM2_COMPARE_FIELDS) {
  const diffs = [];
  let sameCount = 0;
  for (const [label, key] of fields || []) {
    if (key === 'index' || key === 'filename') continue;
    const va = form2CompareFieldValue(oldRec, key);
    const vb = form2CompareFieldValue(newRec, key);
    if (form2FieldValuesDiffer(key, va, vb)) diffs.push({ label, key, old: va, new: vb });
    else sameCount += 1;
  }
  return { diffCount: diffs.length, sameCount, diffs };
}

/** Normalize text for assessment／checked compare: collapse whitespace. */
function normScopeText(v) {
  return String(v ?? '').replace(/\s+/g, ' ').trim();
}

// 舊／新 Form 2 對比不顯示「可否移除 Remove?」「可否限制 Restrict?」，亦不計入差異（t35u）。
// 抽取／匯出分頁「目標物／風險摘要＋已勾選／相片說明」仍保留呢兩欄。
const TARGET_COLS = [
  ['no', '目標物編號'],
  ['description', '目標物的描述 Target Description'],
  ['zone', '目標物範圍 Target Zone'],
  ['occupancy', '佔用率 Occupancy'],
];
const RISK_COLS = [
  ['no', '編號'],
  ['treePart', '樹木部分 Tree Part'],
  ['condition', '關注狀況 Condition'],
  ['partSize', '部位大小 (mm)'],
  ['fallDistance', '下墜距離 (m)'],
  ['failure', '倒塌 Failure'],
  ['impact', '影響 Impact'],
  ['failureAndImpact', '倒塌並影響'],
  ['consequences', '後果'],
  ['riskRating', '風險評級'],
];
// 目標物編號 1/2/3 唔當作緩減措施差異（t35u），所以唔放入比較欄。
const MITIGATION_COLS = [
  ['treePart', '樹木部分 Tree Part'],
  ['measures', '緩減措施 Mitigation Measures'],
  ['completionDate', '預算完成日期'],
  ['residualRisk', '剩餘風險 Residual Risk'],
];

/** Scalar summary fields of 目標物／風險摘要 (assessment tab). */
export const FORM2_ASSESSMENT_SCALAR_FIELDS = [
  ['綜合樹木風險 Overall tree risk rating', 'overallRisk'],
  ['綜合剩餘風險 Overall residual risk', 'residualRisk'],
  ['下次檢查日期 Next inspection date', 'nextInsp'],
  ['備註 Notes', 'notes'],
];

function compareRowTable(oldRows, newRows, cols) {
  const a = oldRows || [];
  const b = newRows || [];
  const n = Math.max(a.length, b.length);
  const rows = [];
  let diffCount = 0;
  for (let i = 0; i < n; i++) {
    const ra = a[i];
    const rb = b[i];
    const cells = cols.map(([key, label]) => {
      const va = ra ? normScopeText(ra[key]) : '';
      const vb = rb ? normScopeText(rb[key]) : '';
      const different = va !== vb;
      return { key, label, old: va, new: vb, different };
    });
    const rowDiffs = cells.filter((c) => c.different).length;
    let rowStatus = 'same';
    if (!ra && rb) rowStatus = 'added';
    else if (ra && !rb) rowStatus = 'removed';
    else if (rowDiffs) rowStatus = 'changed';
    diffCount += rowDiffs;
    rows.push({ old: ra || null, new: rb || null, cells, different: rowStatus !== 'same', rowStatus });
  }
  return {
    columns: cols.map(([key, label]) => ({ key, label })),
    rows,
    diffCount,
    changed: diffCount > 0,
  };
}

function checkedKey(it) {
  return `${normScopeText(it?.section)}|${normScopeText(it?.label)}`;
}

/**
 * Compare 已勾選 items (after filterDisplayCheckedItems, same as assessment tab)
 * aligned by section, order-insensitive within a section.
 */
function compareCheckedItems(oldItems, newItems) {
  const a = filterDisplayCheckedItems(oldItems || []);
  const b = filterDisplayCheckedItems(newItems || []);
  const sections = [];
  const sectionMap = new Map();
  const getSection = (name) => {
    const key = normScopeText(name) || '（未分類）';
    if (!sectionMap.has(key)) {
      const g = { section: key, old: [], new: [], added: [], removed: [], same: [], changed: false, page: null, y: null };
      sectionMap.set(key, g);
      sections.push(g);
    }
    return sectionMap.get(key);
  };
  // Track the earliest form position (page, then top-to-bottom y) of each section.
  const notePos = (g, it) => {
    if (it?.page == null || it?.page === '') return;
    const page = Number(it.page);
    const y = it?.y == null ? NaN : Number(it.y);
    if (!Number.isFinite(page)) return;
    const yy = Number.isFinite(y) ? y : -Infinity;
    if (g.page == null || page < g.page || (page === g.page && yy > g.y)) {
      g.page = page;
      g.y = yy;
    }
  };
  for (const it of a) {
    const g = getSection(it.section);
    g.old.push(normScopeText(it.label));
    notePos(g, it);
  }
  for (const it of b) {
    const g = getSection(it.section);
    g.new.push(normScopeText(it.label));
    notePos(g, it);
  }
  // Order groups as they appear on the Form 2 (page order, top to bottom).
  // Sections only present in the new Form slot in by their own position.
  // Items without position info keep their original (extraction) order.
  if (sections.some((g) => g.page != null)) {
    const rank = new Map(sections.map((g, i) => [g, i]));
    sections.sort((ga, gb) => {
      if (ga.page != null && gb.page != null) {
        return ga.page - gb.page || gb.y - ga.y || rank.get(ga) - rank.get(gb);
      }
      return rank.get(ga) - rank.get(gb);
    });
  }

  let added = 0;
  let removed = 0;
  for (const g of sections) {
    const pool = [...g.new];
    for (const label of g.old) {
      const idx = pool.indexOf(label);
      if (idx >= 0) {
        pool.splice(idx, 1);
        g.same.push(label);
      } else {
        g.removed.push(label);
      }
    }
    g.added = pool;
    g.changed = g.added.length > 0 || g.removed.length > 0;
    added += g.added.length;
    removed += g.removed.length;
  }
  return {
    sections,
    oldCount: a.length,
    newCount: b.length,
    addedCount: added,
    removedCount: removed,
    diffCount: added + removed,
    changed: added + removed > 0,
  };
}

const TREE_STATUS_SECTION_RE = /Tree Status|樹木類別/i;

/** Checked Tree Status 樹木類別 labels only (unchecked boxes are never extracted). */
export function checkedTreeStatusLabels(rec) {
  const out = [];
  for (const it of filterDisplayCheckedItems(rec?.checkedItems || [])) {
    if (!TREE_STATUS_SECTION_RE.test(String(it?.section || ''))) continue;
    const label = normScopeText(it?.label);
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

/** Height / crown spread: numeric compare with the same 0.1 m tolerance as Form 2 vs Excel. */
function numericScopeDiffer(a, b, tol = 0.1) {
  const sa = normScopeText(a);
  const sb = normScopeText(b);
  const na = Number(sa);
  const nb = Number(sb);
  if (sa !== '' && sb !== '' && Number.isFinite(na) && Number.isFinite(nb)) return Math.abs(na - nb) > tol;
  return sa !== sb;
}

/**
 * Tree Information block for old/new compare: 樹種, 樹高, 樹冠闊度, Aggregated DBH 總胸徑, 樹木類別已選.
 */
export function compareTreeInfoFields(oldRec, newRec) {
  const speciesOld = normScopeText(form2CompareFieldValue(oldRec, 'species'));
  const speciesNew = normScopeText(form2CompareFieldValue(newRec, 'species'));
  const heightOld = normScopeText(form2CompareFieldValue(oldRec, 'height'));
  const heightNew = normScopeText(form2CompareFieldValue(newRec, 'height'));
  const spreadOld = normScopeText(form2CompareFieldValue(oldRec, 'spread'));
  const spreadNew = normScopeText(form2CompareFieldValue(newRec, 'spread'));
  const dbhOld = normScopeText(form2CompareFieldValue(oldRec, 'dbh'));
  const dbhNew = normScopeText(form2CompareFieldValue(newRec, 'dbh'));
  const statusOld = checkedTreeStatusLabels(oldRec);
  const statusNew = checkedTreeStatusLabels(newRec);
  const statusDiffer = statusOld.length !== statusNew.length
    || [...statusOld].sort().join('\n') !== [...statusNew].sort().join('\n');
  const rows = [
    { label: '樹種 Tree Species', key: 'species', old: speciesOld, new: speciesNew, different: !speciesScientificNamesMatch(speciesOld, speciesNew) },
    { label: '樹高 (m) Tree Height', key: 'height', old: heightOld, new: heightNew, different: numericScopeDiffer(heightOld, heightNew) },
    { label: '樹冠闊度 (m) Crown Spread', key: 'spread', old: spreadOld, new: spreadNew, different: numericScopeDiffer(spreadOld, spreadNew) },
    { label: 'Aggregated DBH (mm) 總胸徑', key: 'dbh', old: dbhOld, new: dbhNew, different: numericScopeDiffer(dbhOld, dbhNew, 0.5) },
    { label: '樹木類別已選 Tree Status', key: 'treeStatus', old: statusOld.join('\n'), new: statusNew.join('\n'), oldList: statusOld, newList: statusNew, different: statusDiffer },
  ];
  const changedLabels = rows.filter((r) => r.different).map((r) => ({
    species: '樹種', height: '樹高', spread: '樹冠闊度', dbh: 'Aggregated DBH 總胸徑', treeStatus: '樹木類別',
  }[r.key]));
  const diffCount = rows.filter((r) => r.different).length;
  return { rows, diffCount, changed: diffCount > 0, changedLabels };
}

const MITIGATION_CONTENT_KEYS = ['treePart', 'measures', 'completionDate', 'residualRisk'];

function mitigationContentKey(row) {
  return MITIGATION_CONTENT_KEYS.map((k) => normScopeText(row?.[k])).join('\u0001');
}

/**
 * 緩減措施通常有 3 行，內容相同（t35u）。每邊第 2、3 行如果同該邊第 1 行內容一樣，就當作重複。
 * 保留第 1 行；之後某一行，只要舊或新任何一邊嗰行同該邊第 1 行內容不同先保留。
 * 一邊有該行、另一邊冇：如果有嗰行同自己第 1 行一樣，只係重複行數唔同，唔當作內容差異。
 * 比較內容：樹木部分、緩減措施、預算完成日期、剩餘風險；目標物編號唔計。
 * @returns {number[]} 保留嘅原始行索引（0-based）
 */
export function mitigationRowsToShow(oldRows, newRows) {
  const a = oldRows || [];
  const b = newRows || [];
  const n = Math.max(a.length, b.length);
  if (!n) return [];
  const keep = [0];
  const laterDiffers = (rows, i) => i < rows.length && mitigationContentKey(rows[i]) !== mitigationContentKey(rows[0]);
  for (let i = 1; i < n; i++) {
    if (laterDiffers(a, i) || laterDiffers(b, i)) keep.push(i);
  }
  return keep;
}

function compareMitigationTable(oldRows, newRows) {
  const a = oldRows || [];
  const b = newRows || [];
  const keep = mitigationRowsToShow(a, b);
  const table = compareRowTable(keep.map((i) => a[i]), keep.map((i) => b[i]), MITIGATION_COLS);
  table.rows.forEach((row, j) => {
    const i = keep[j];
    row.sourceIndex = i;
    const noOld = row.old ? normScopeText(row.old.no) : '';
    const noNew = row.new ? normScopeText(row.new.no) : '';
    row.labelNo = noOld || noNew || String(i + 1);
  });
  table.collapsed = Math.max(a.length, b.length) - keep.length;
  return table;
}

const LOCATION_TYPE_SECTION_RE = /Location Type|地點類別/i;
const TREE_PIT_LABEL_RE = /Tree pit\s*\/\s*Tree ring|樹穴\s*\/\s*樹圈/i;
const LARGE_TREE_LABEL_RE = /Large Tree|大樹/i;

function firstFiniteNumber(v) {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!s) return null;
  const m = s.match(/-?\d+(?:\.\d+)?/);
  if (m && Number.isFinite(Number(m[0]))) return Number(m[0]);
  return null;
}

/**
 * 單份 Form 2 勾選一致性（t36u）。用未過濾嘅 checkedItems，避免顯示過濾收埋 Tree pit / Large Tree。
 * - 分流顏色 Orange：Location Type「Tree pit/Tree ring 樹穴/樹圈」必須已剔。
 * - 樹高 ≥ 9 m 或 Aggregated DBH 總胸徑 ≥ 500 mm：Tree Status「Large Tree … 大樹」必須已剔。
 * 反方向（唔係 Orange 但剔咗 Tree pit、細樹剔咗 Large Tree）唔標示。
 */
export function checkForm2TickConsistency(rec) {
  const items = Array.isArray(rec?.checkedItems) ? rec.checkedItems : [];
  const triageRaw = normScopeText(rec?.triage);
  const triage = normalizeTriageColour(triageRaw) || triageRaw;
  const isOrange = /^orange$/i.test(String(triage).trim());
  const treePitTicked = items.some((it) => TREE_PIT_LABEL_RE.test(String(it?.label || '')));
  const largeTreeTicked = items.some((it) => {
    const section = String(it?.section || '');
    const label = String(it?.label || '').trim();
    if (!LARGE_TREE_LABEL_RE.test(label)) return false;
    return !section || TREE_STATUS_SECTION_RE.test(section);
  });
  const height = firstFiniteNumber(rec?.height);
  const dbh = firstFiniteNumber(rec?.dbh);
  const largeRequired = (height != null && height >= 9) || (dbh != null && dbh >= 500);

  const rules = [];
  if (isOrange) {
    rules.push({
      key: 'orangeTreePit',
      applies: true,
      pass: treePitTicked,
      message: treePitTicked
        ? '分流顏色 Orange，已剔 Tree pit/Tree ring'
        : '分流顏色 Orange，但未剔 Tree pit/Tree ring',
    });
  } else {
    rules.push({
      key: 'orangeTreePit',
      applies: false,
      pass: true,
      message: '分流顏色 ' + (triage || '未能提取') + '，唔使剔 Tree pit/Tree ring',
    });
  }
  if (largeRequired) {
    rules.push({
      key: 'largeTree',
      applies: true,
      pass: largeTreeTicked,
      message: largeTreeTicked
        ? '樹高 ≥ 9 m 或總胸徑 ≥ 500 mm，已剔 Large Tree'
        : '樹高 ≥ 9 m 或總胸徑 ≥ 500 mm，但未剔 Large Tree',
    });
  } else {
    rules.push({
      key: 'largeTree',
      applies: false,
      pass: true,
      message: '樹高 < 9 m 及總胸徑 < 500 mm，唔使剔 Large Tree',
    });
  }
  const issues = rules.filter((r) => r.applies && !r.pass).map((r) => r.message);
  return {
    triage: String(triage || ''),
    height,
    dbh,
    isOrange,
    treePitTicked,
    largeTreeTicked,
    largeRequired,
    rules,
    issues,
    ok: issues.length === 0,
    summary: issues.length ? '不符合' : '符合',
  };
}

/**
 * 相片說明 ↔ 已剔項目一致性（t38u）。
 * - 無任何相片說明 →「沒有相片說明，未能對比」（唔將已剔缺陷標成不一致）
 * - 通用說明（Tree location plan、Crown/Trunk/Root condition、Whole view）唔當缺陷
 * - Restricted root / Root restriction 唔對應勾選、唔標示
 * - 雙向：說明提到缺陷但未剔 ↔ 不一致；已剔但說明沒有 ↔ 不一致
 */
const PHOTO_CAPTION_TICK_RULES = [
  {
    key: 'rootWound',
    captionLabel: 'Wound on root',
    sectionLabel: '根部狀況',
    tickLabel: 'Wounds or mechanical injury',
    captionMatch: (cap) => {
      const c = String(cap || '').toLowerCase();
      if (!/\bwounds?\b/.test(c)) return false;
      if (!/\broots?\b/.test(c)) return false;
      return true;
    },
    tickMatch: (it) =>
      /Root Conditions|根部狀況/i.test(String(it?.section || '')) &&
      /Wounds or mechanical injury|傷痕或機械破損/i.test(String(it?.label || '')),
  },
  {
    key: 'trunkWound',
    captionLabel: 'Wound on trunk',
    sectionLabel: '主幹狀況',
    tickLabel: 'Wounds or mechanical injury',
    captionMatch: (cap) => {
      const c = String(cap || '').toLowerCase();
      if (!/\bwounds?\b/.test(c)) return false;
      if (!/\btrunk\b/.test(c)) return false;
      return true;
    },
    tickMatch: (it) =>
      /Trunk Conditions|主幹狀況/i.test(String(it?.section || '')) &&
      /Wounds or mechanical injury|傷痕或機械破損/i.test(String(it?.label || '')),
  },
  {
    key: 'branchWound',
    captionLabel: 'Wound on branch',
    sectionLabel: '樹枝狀況',
    tickLabel: 'Wounds or mechanical injury',
    captionMatch: (cap) => {
      const c = String(cap || '').toLowerCase();
      if (!/\bwounds?\b/.test(c)) return false;
      if (!/\bbranch(es)?\b/.test(c)) return false;
      return true;
    },
    tickMatch: (it) =>
      /Branch Conditions|樹枝狀況/i.test(String(it?.section || '')) &&
      /Wounds or mechanical injury|傷痕或機械破損/i.test(String(it?.label || '')),
  },
  {
    key: 'coDominant',
    captionLabel: 'Co-dominant branches',
    sectionLabel: '樹枝狀況',
    tickLabel: 'Co-dominant branches',
    captionMatch: (cap) => /co-?dominant\s+branches?/i.test(String(cap || '')),
    tickMatch: (it) =>
      /Branch Conditions|樹枝狀況/i.test(String(it?.section || '')) &&
      /Co-dominant branches|等勢枝/i.test(String(it?.label || '')),
  },
  {
    key: 'girdlingRoot',
    captionLabel: 'Girdling roots',
    sectionLabel: '根部狀況',
    tickLabel: 'Girdling root',
    captionMatch: (cap) => /girdling\s+roots?/i.test(String(cap || '')),
    tickMatch: (it) =>
      /Root Conditions|根部狀況/i.test(String(it?.section || '')) &&
      /Girdling roots?|纏繞根/i.test(String(it?.label || '')),
  },
  {
    key: 'exposedRoot',
    captionLabel: 'Exposed root',
    sectionLabel: '根部狀況',
    tickLabel: 'Exposed root',
    captionMatch: (cap) => /exposed\s+roots?/i.test(String(cap || '')),
    tickMatch: (it) =>
      /Root Conditions|根部狀況/i.test(String(it?.section || '')) &&
      /Exposed\s*roots?|根部外露/i.test(String(it?.label || '')),
  },
  {
    key: 'leaningTrunk',
    captionLabel: 'Leaning trunk',
    sectionLabel: '傾斜',
    tickLabel: 'Yes',
    captionMatch: (cap) => /leaning\s+trunk/i.test(String(cap || '')),
    tickMatch: (it) =>
      /^Lean\s*傾斜/i.test(String(it?.section || '').trim()) &&
      /^yes\b/i.test(String(it?.label || '').trim()),
  },
  {
    key: 'epiphytic',
    captionLabel: 'Epiphytic plants',
    sectionLabel: '樹枝狀況',
    tickLabel: 'Parasitic or epiphytic plants',
    captionMatch: (cap) => /epiphytic\s+plants?/i.test(String(cap || '')),
    tickMatch: (it) => /Parasitic or epiphytic plants|寄生或附生植物/i.test(String(it?.label || '')),
  },
];

function captionTextOfEntry(entry) {
  if (entry == null) return '';
  if (typeof entry === 'string') return entry;
  return entry.caption ?? '';
}

export function checkPhotoCaptionTickConsistency(rec) {
  const rawCaptions = Array.isArray(rec?.photoCaptions) ? rec.photoCaptions : [];
  const captionTexts = rawCaptions.map(captionTextOfEntry).filter((t) => String(t).trim());
  const items = Array.isArray(rec?.checkedItems) ? rec.checkedItems : [];

  if (!captionTexts.length) {
    return {
      hasCaptions: false,
      ok: true,
      inconclusive: true,
      summary: '沒有相片說明，未能對比',
      issues: [],
      matches: [],
      rules: [],
    };
  }

  // Defect matching ignores generic captions; Restricted root is simply unmatched (no rule).
  const specificCaptions = captionTexts.filter((c) => !isGenericPhotoCaption(c));
  const issues = [];
  const matches = [];
  const ruleResults = [];

  for (const rule of PHOTO_CAPTION_TICK_RULES) {
    const captionHit = specificCaptions.some((c) => rule.captionMatch(c));
    const tickHit = items.some((it) => rule.tickMatch(it));
    let status = 'n/a';
    if (captionHit && tickHit) {
      status = 'match';
      matches.push(
        '相片 ' + rule.captionLabel + ' 與' + rule.sectionLabel + ' ' + rule.tickLabel + ' 一致'
      );
    } else if (captionHit && !tickHit) {
      status = 'caption_without_tick';
      issues.push(
        '相片 ' + rule.captionLabel + '，但' + rule.sectionLabel + '未剔 ' + rule.tickLabel
      );
    } else if (!captionHit && tickHit) {
      status = 'tick_without_caption';
      issues.push(
        rule.sectionLabel + '已剔 ' + rule.tickLabel + '，但相片沒有 ' + rule.captionLabel
      );
    }
    ruleResults.push({
      key: rule.key,
      captionHit,
      tickHit,
      status,
    });
  }

  return {
    hasCaptions: true,
    ok: issues.length === 0,
    inconclusive: false,
    summary: issues.length ? '不一致' : '一致',
    issues,
    matches,
    rules: ruleResults,
  };
}


/**
 * Compare old vs new Form 2 using 目標物／風險摘要 + 已勾選 only:
 * Target Assessment, Risk Categorisation, Mitigation Measures,
 * Overall tree risk rating, Overall residual risk, Next inspection date, Notes,
 * and display-filtered 已勾選項目. Generic metrics (height/DBH/species/dates...) are excluded.
 */
export function compareAssessmentCheckedScope(oldRec, newRec) {
  const scalars = FORM2_ASSESSMENT_SCALAR_FIELDS.map(([label, key]) => {
    const va = normScopeText(form2CompareFieldValue(oldRec, key));
    const vb = normScopeText(form2CompareFieldValue(newRec, key));
    return { label, key, old: va, new: vb, different: va !== vb };
  });
  const targets = compareRowTable(oldRec?.targets, newRec?.targets, TARGET_COLS);
  const risks = compareRowTable(oldRec?.risks, newRec?.risks, RISK_COLS);
  const mitigations = compareMitigationTable(oldRec?.mitigations, newRec?.mitigations);
  const checked = compareCheckedItems(oldRec?.checkedItems, newRec?.checkedItems);
  const treeInfo = compareTreeInfoFields(oldRec, newRec);
  const scalarDiffs = scalars.filter((s) => s.different).length;
  // A Tree Status change is already counted inside 已勾選 when that section is listed there; don't count it twice.
  const statusInChecked = checked.sections.some((g) => TREE_STATUS_SECTION_RE.test(g.section) && g.changed);
  const statusRow = treeInfo.rows.find((r) => r.key === 'treeStatus');
  const treeInfoCounted = treeInfo.diffCount - (statusInChecked && statusRow?.different ? 1 : 0);
  const diffCount = scalarDiffs + targets.diffCount + risks.diffCount + mitigations.diffCount + checked.diffCount + treeInfoCounted;
  const changedSections = [];
  // Report order: Tree Information (樹種、樹高、樹冠闊度、Aggregated DBH 總胸徑、樹木類別) → Target Assessment → 已勾選 → Risk Categorisation → Mitigation Measures → 風險摘要及備註
  changedSections.push(...treeInfo.changedLabels);
  if (targets.changed) changedSections.push('目標物評估');
  if (checked.changed) changedSections.push('已勾選');
  if (risks.changed) changedSections.push('風險類別');
  if (mitigations.changed) changedSections.push('緩減措施');
  for (const s of scalars) if (s.different) changedSections.push(s.label.split(' ')[0]);
  return {
    scalars,
    targets,
    risks,
    mitigations,
    checked,
    treeInfo,
    diffCount,
    changed: diffCount > 0,
    changedSections,
  };
}

function indexRecordsByTreeId(records) {
  const map = new Map();
  for (const rec of sortForm2Records(records || [])) {
    const id = normalizeTreeIdKey(recordTreeId(rec));
    if (!isUsableTreeId(id)) continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(rec);
  }
  return map;
}

/**
 * Match old vs new Form 2 lists by normalized Tree ID (natural sort).
 * When one side has multiple PDFs for the same ID, the last after sortForm2Records is used
 * as the primary pair (latest inspection date when dates exist), with counts retained.
 * `changed` / `diffSummary` use 樹木資料 (樹種、樹高、樹冠闊度、Aggregated DBH 總胸徑、樹木類別已選) + 目標物／風險摘要＋已勾選; `fullDiffSummary` keeps all fields.
 */
export function mergeOldNewByTreeId(oldRecords, newRecords) {
  const oldMap = indexRecordsByTreeId(oldRecords);
  const newMap = indexRecordsByTreeId(newRecords);
  const allIds = [...new Set([...oldMap.keys(), ...newMap.keys()])];
  allIds.sort(compareDeptTreeIds);
  return allIds.map((id) => {
    const oldList = oldMap.get(id) || [];
    const newList = newMap.get(id) || [];
    const oldRec = oldList.length ? oldList[oldList.length - 1] : null;
    const newRec = newList.length ? newList[newList.length - 1] : null;
    let status = '只有新';
    if (oldRec && newRec) status = '兩邊都有';
    else if (oldRec) status = '只有舊';
    let changed = null;
    let diffSummary = null;
    let fullDiffSummary = null;
    if (oldRec && newRec) {
      diffSummary = compareAssessmentCheckedScope(oldRec, newRec);
      changed = diffSummary.changed;
      fullDiffSummary = countForm2FieldDiffs(oldRec, newRec);
    }
    return {
      treeId: id,
      status,
      old: oldRec,
      new: newRec,
      oldCount: oldList.length,
      newCount: newList.length,
      changed,
      diffCount: diffSummary ? diffSummary.diffCount : null,
      diffSummary,
      fullDiffSummary,
      fullDiffCount: fullDiffSummary ? fullDiffSummary.diffCount : null,
    };
  });
}

/**
 * Build a lowercase search blob from extracted Form 2 text areas
 * (notes, targets, risks, mitigations, captions, checked labels, raw text).
 */
export function buildForm2SearchBlob(rec) {
  if (!rec) return '';
  if (rec.searchBlob) return String(rec.searchBlob);
  const parts = [];
  const push = (v) => {
    const s = String(v ?? '').trim();
    if (s) parts.push(s);
  };
  push(rec.notes);
  push(rec.notesFull);
  push(rec.mitigation);
  push(rec.location);
  push(rec.district);
  push(rec.overallRisk || rec.overallTreeRisk);
  push(rec.residualRisk || rec.overallResidualRisk);
  push(rec.rawText || rec.text || rec.raw);
  for (const t of rec.targets || []) {
    push(t.description);
    push(t.zone);
    push(t.occupancy);
    push(t.remove);
    push(t.restrict);
  }
  for (const r of rec.risks || []) {
    for (const v of Object.values(r || {})) push(v);
  }
  for (const m of rec.mitigations || []) {
    for (const v of Object.values(m || {})) push(v);
  }
  for (const c of filterDisplayPhotoCaptions(rec.photoCaptions || [])) push(captionTextOf(c));
  for (const it of filterDisplayCheckedItems(rec.checkedItems || [])) {
    push(it.section);
    push(it.label);
  }
  return parts.join('\n').toLowerCase();
}

/**
 * Tokenize review free-text into distinctive phrases.
 * Strips a leading "Review ", splits on separators / known heads, keeps length ≥ 4.
 */
export function tokenizeReviewPhrases(reviewText) {
  let s = String(reviewText ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return [];
  s = s.replace(/^Review\s+/i, '').trim();
  if (!s) return [];

  const parts = s
    .split(
      /\s*(?:[\n|;•]+|(?=Topography\s*:)|(?=\breview\s+remarks\b)|(?=\bTarget\s+occupancy\b)|(?=\bbuttress\s+root\b))/i
    )
    .map((x) => x.trim())
    .filter(Boolean);

  const phrases = [];
  for (const part of parts) {
    const colon = part.match(/^([^:]{2,60}):\s*(.+)$/);
    if (colon) {
      const label = colon[1].trim();
      const after = colon[2].trim();
      if (after.length >= 4) {
        phrases.push(`${label}: ${after}`);
        phrases.push(after);
      } else if (part.length >= 4) {
        phrases.push(part);
      }
      continue;
    }
    if (part.length >= 4) phrases.push(part);
  }

  // If still a single very long blob with no useful splits, keep whole string only.
  if (!phrases.length && s.length >= 4) phrases.push(s);

  const seen = new Set();
  const out = [];
  for (const p of phrases) {
    const k = p.toLowerCase();
    if (seen.has(k)) continue;
    // Drop ultra-generic leftovers / bare labels
    if (/^(remarks?|target|occasional|review)$/i.test(p)) continue;
    if (/^[^:]+:\s*$/.test(p)) continue;
    seen.add(k);
    out.push(p);
  }
  return out;
}

/**
 * Case-insensitive presence of review phrases in a Form 2 search blob.
 * @returns {{status: string, foundCount: number, total: number, results: Array<{phrase:string,found:boolean}>}}
 */
export function reviewPhrasesInBlob(phrases, blob) {
  const list = Array.isArray(phrases) ? phrases : [];
  const hay = String(blob ?? '').toLowerCase();
  const results = list.map((p) => {
    const phrase = String(p ?? '').trim();
    return { phrase, found: Boolean(phrase) && hay.includes(phrase.toLowerCase()) };
  });
  const foundCount = results.filter((r) => r.found).length;
  let status = '無片語';
  if (list.length) {
    if (foundCount === list.length) status = '有出現';
    else if (foundCount === 0) status = '未見';
    else status = '部分出現';
  }
  return { status, foundCount, total: list.length, results };
}

function looksLikeTreeIdCell(value) {
  const s = String(value ?? '').trim();
  if (!s || /^(樹木號碼|tree\s*id|dept\.?\s*tree|tree\s*no)/i.test(s)) return false;
  // Require a Dept. Tree ID style token (…-T1234) or clear prefix+digits.
  if (/[A-Za-z]{1,12}[-_]?\d*[-_]?T\d+/i.test(s)) return true;
  const parsed = parseDeptTreeId(s);
  return Boolean(parsed && parsed.number != null && parsed.prefix);
}

/**
 * Parse pasted review text: col1 Tree ID, col2 remarks (tab / | / ， / comma).
 * Header row optional.
 */
export function parseReviewRowsFromText(text) {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m =
      trimmed.match(/^([A-Za-z0-9._\-\/]+)\s*[\t|｜]\s*(.*)$/) ||
      trimmed.match(/^([A-Za-z0-9._\-\/]+)\s*[，,]\s+(.+)$/) ||
      trimmed.match(/^([A-Za-z]{1,12}[-_]?\d*[-_]?T\d+)\s+(.+)$/i);
    if (!m) continue;
    if (!looksLikeTreeIdCell(m[1])) continue;
    rows.push({ treeId: normalizeTreeIdKey(m[1]), text: String(m[2] ?? '').trim() });
  }
  return rows;
}

/**
 * Parse Excel/CSV AOA for review rows (col1 Tree ID, col2 text). Header optional.
 */
export function parseReviewRowsFromAoa(aoa) {
  const rows = [];
  for (const row of aoa || []) {
    if (!row || !row.length) continue;
    const c0 = String(row[0] ?? '').trim();
    const c1 = row.length > 1 ? String(row[1] ?? '').trim() : '';
    if (!looksLikeTreeIdCell(c0)) continue;
    rows.push({ treeId: normalizeTreeIdKey(c0), text: c1 });
  }
  return rows;
}

/**
 * Per review row: Form 2 change status + whether phrases appear in the **new** Form 2 blob.
 */
export function evaluateReviewFollowUp(reviewRows, mergedPairs) {
  const byId = new Map((mergedPairs || []).map((p) => [normalizeTreeIdKey(p.treeId), p]));
  return (reviewRows || []).map((rr) => {
    const treeId = normalizeTreeIdKey(rr.treeId);
    const phrases = tokenizeReviewPhrases(rr.text);
    const pair = byId.get(treeId) || null;
    let formChange = '缺 Form 2';
    let phraseStatus = '無新 Form';
    let phraseDetail = null;
    if (pair) {
      if (pair.status === '兩邊都有') {
        formChange = pair.changed ? '有改動' : '無改動';
        phraseDetail = reviewPhrasesInBlob(phrases, buildForm2SearchBlob(pair.new));
        phraseStatus = phraseDetail.status;
      } else if (pair.status === '只有新') {
        formChange = '只有新';
        phraseDetail = reviewPhrasesInBlob(phrases, buildForm2SearchBlob(pair.new));
        phraseStatus = phraseDetail.status;
      } else if (pair.status === '只有舊') {
        formChange = '只有舊';
        phraseStatus = '無新 Form';
      }
    }
    return {
      treeId,
      reviewText: String(rr.text ?? ''),
      phrases,
      formChange,
      phraseStatus,
      phraseDetail,
      pair,
    };
  });
}


function firstDisplaySpelling(raw) {
  return String(raw ?? '').trim();
}

/**
 * Count Form 2s by Inspection Officer + inspection date.
 * @param {Array<{officer?: string, date?: string, filename?: string, treeId?: string, tree_id?: string}>} records
 * @param {number} [limit=15]
 * @returns {{groups: Array<{officer: string, date: string, count: number, overLimit: boolean, items: object[], key: string}>, missing: object[], limit: number, overLimitGroups: object[]}}
 */
export function summarizeDailyOfficerCounts(records, limit = DAILY_FORM2_LIMIT) {
  const cap = Number.isFinite(limit) ? limit : DAILY_FORM2_LIMIT;
  const groupsMap = new Map();
  const missing = [];

  for (const rec of records || []) {
    const rawOfficer = rec?.officer;
    const rawDate = rec?.date;
    if (isMissingOfficerOrDate(rawOfficer, rawDate)) {
      missing.push(rec);
      continue;
    }
    const key = dailyOfficerDateKey(rawOfficer, rawDate);
    if (!groupsMap.has(key)) {
      groupsMap.set(key, {
        officer: firstDisplaySpelling(rawOfficer),
        date: normalizeDateToken(rawDate),
        count: 0,
        overLimit: false,
        items: [],
        key,
      });
    }
    const group = groupsMap.get(key);
    group.items.push(rec);
    group.count += 1;
  }

  const groups = [...groupsMap.values()].map((g) => ({
    ...g,
    overLimit: g.count > cap,
    items: sortForm2Records(g.items),
  }));

  groups.sort((a, b) => {
    if (a.overLimit !== b.overLimit) return a.overLimit ? -1 : 1;
    const byOfficer = a.officer.localeCompare(b.officer, 'en');
    if (byOfficer) return byOfficer;
    return compareDmy(a.date, b.date);
  });

  return {
    groups,
    missing: sortForm2Records(missing),
    limit: cap,
    overLimitGroups: groups.filter((g) => g.overLimit),
  };
}

export function isOverLimitRecord(summary, officer, date) {
  const key = dailyOfficerDateKey(officer, date);
  if (!key || !summary) return false;
  return (summary.groups || []).some((g) => g.overLimit && g.key === key);
}

function defaultEscapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[m]));
}

function quotaItemLabel(it) {
  const id = it?.treeId || it?.tree_id || '';
  const fn = it?.filename || '';
  if (id && fn) return `${id}（${fn}）`;
  return id || fn || '';
}

/**
 * HTML for the daily Form 2 quota summary table (zh-HK).
 * Always includes columns 巡查人員 / 巡檢日期 / 份數 / 是否超限.
 */
export function renderDailyQuotaSummaryHtml(summary, escapeHtml = defaultEscapeHtml) {
  const esc = escapeHtml || defaultEscapeHtml;
  const groups = summary?.groups || [];
  const missing = summary?.missing || [];
  const limit = summary?.limit ?? DAILY_FORM2_LIMIT;
  const over = (summary?.overLimitGroups || groups.filter((g) => g.overLimit)).length;

  let html = `<div class="quota-summary">
    <div class="summary-box">
      每日份數上限：同一巡查人員於同一<strong>巡檢日期</strong>（Date and Time of Inspection／巡查日期及時間）最多 <strong>${limit}</strong> 份 Form 2；不以「完成表格2日期」計算。<br>
      超限組別：<strong class="${over ? 'mismatch' : 'match'}">${over}</strong>
      　｜　未能提取人員或日期：<strong>${missing.length}</strong>
    </div>
    <table><thead><tr>
      <th>巡查人員</th><th>巡檢日期</th><th>份數</th><th>是否超限</th><th>樹木／檔名</th>
    </tr></thead><tbody>`;

  if (!groups.length) {
    html += `<tr><td colspan="5" style="color:#6c757d">沒有可計入每日份數的記錄（須同時提取到巡查人員及巡檢日期）。</td></tr>`;
  }

  for (const g of groups) {
    const labels = g.items.map(quotaItemLabel).filter(Boolean).join('、');
    html += `<tr class="${g.overLimit ? 'overlimit-row' : ''}">
      <td>${esc(g.officer)}</td>
      <td>${esc(g.date)}</td>
      <td>${g.count}</td>
      <td>${g.overLimit ? '<span class="badge-conflict">超限</span>' : '否'}</td>
      <td>${esc(labels)}</td>
    </tr>`;
  }
  html += '</tbody></table>';

  if (missing.length) {
    const labels = missing.map(quotaItemLabel).filter(Boolean).join('、');
    html += `<div class="summary-box" style="margin-top:12px;background:#fff3cd;border-color:#ffe69c;">
      未能提取巡查人員或巡檢日期的 Form 2（<strong>${missing.length}</strong> 份）會另外列出，不計入任何每日份數組別，亦不會標為超限。
      ${labels ? `<br>${esc(labels)}` : ''}
    </div>`;
  }

  html += '</div>';
  return html;
}

/**
 * Rows for an Excel "每日份數" sheet: officer, date, count, over-limit flag, tree IDs, filenames.
 */
export function dailyQuotaExportRows(summary) {
  const headers = ['巡查人員', '巡檢日期', '份數', '是否超限', 'Tree ID', '檔名'];
  const rows = (summary?.groups || []).map((g) => [
    g.officer,
    g.date,
    g.count,
    g.overLimit ? '超限' : '否',
    g.items.map((it) => it.treeId || it.tree_id || '').filter(Boolean).join(', '),
    g.items.map((it) => it.filename || '').filter(Boolean).join(', '),
  ]);
  const missing = summary?.missing || [];
  if (missing.length) {
    rows.push([]);
    rows.push(['未能提取', '', missing.length, '否（不計入配額）',
      missing.map((it) => it.treeId || it.tree_id || '').filter(Boolean).join(', '),
      missing.map((it) => it.filename || '').filter(Boolean).join(', '),
    ]);
  }
  return [headers, ...rows];
}
