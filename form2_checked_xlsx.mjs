/**
 * Workbook data for 「已勾選項目＋相片說明」 Excel export.
 */

import { sortForm2Records, filterDisplayPhotoCaptions, filterDisplayCheckedItems } from './form2_extract.mjs';

export const CHECKED_ITEMS_XLSX_FILENAME = 'Form2_Checked_Items_and_Photo_Captions.xlsx';

export const CHECKED_ITEMS_SHEET_NAMES = {
  summary: '摘要',
  checked: '已勾選項目',
  captions: '相片說明',
};

const SUMMARY_HEADERS = [
  'Dept. Tree ID 部門樹木編號',
  'Filename 檔名',
  'File Ref. 檔案編號',
  'Inspection Officer 巡查人員',
  'Date and Time of Inspection 巡查日期及時間',
  '已勾選項目 (以 "; " 分隔)',
  '相片說明 (以 "; " 分隔)',
];

const CHECKED_HEADERS = [
  'Dept. Tree ID 部門樹木編號',
  'Filename 檔名',
  'File Ref. 檔案編號',
  '頁碼',
  '章節 Section',
  '已勾選項目',
];

const CAPTION_HEADERS = [
  'Dept. Tree ID 部門樹木編號',
  'Filename 檔名',
  'File Ref. 檔案編號',
  '頁碼',
  '相片序號',
  '相片說明',
];

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return value;
}

function inspDateTime(rec) {
  if (rec?.date && rec?.time) return `${rec.date} ${rec.time}`;
  return rec?.date || rec?.time || '';
}

function recordKeys(rec) {
  return [cell(rec?.treeId || rec?.tree_id), cell(rec?.filename), cell(rec?.file_ref)];
}

/**
 * Build checked-items / photo-captions workbook AOA data.
 * Sorts with sortForm2Records. Same Tree ID stays one row/section per file.
 */
export function buildCheckedItemsWorkbookData(records) {
  const list = sortForm2Records(Array.isArray(records) ? records : records ? [records] : []);

  const summary = [SUMMARY_HEADERS.slice()];
  const checked = [CHECKED_HEADERS.slice()];
  const captions = [CAPTION_HEADERS.slice()];

  for (const rec of list) {
    const items = filterDisplayCheckedItems(rec.checkedItems || []);
    const caps = filterDisplayPhotoCaptions(rec.photoCaptions || []);
    summary.push([
      ...recordKeys(rec),
      cell(rec.officer),
      cell(inspDateTime(rec)),
      items.map((it) => it.label).filter(Boolean).join('; '),
      caps.map((c) => c.caption).filter(Boolean).join('; '),
    ]);

    for (const it of items) {
      checked.push([
        ...recordKeys(rec),
        cell(it.page),
        cell(it.section),
        cell(it.label),
      ]);
    }

    for (const c of caps) {
      captions.push([
        ...recordKeys(rec),
        cell(c.page),
        cell(c.index),
        cell(c.caption),
      ]);
    }
  }

  return {
    filename: CHECKED_ITEMS_XLSX_FILENAME,
    sheets: [
      { name: CHECKED_ITEMS_SHEET_NAMES.summary, aoa: summary },
      { name: CHECKED_ITEMS_SHEET_NAMES.checked, aoa: checked },
      { name: CHECKED_ITEMS_SHEET_NAMES.captions, aoa: captions },
    ],
  };
}

/**
 * Dedicated 「樹木號碼 + 相片說明」 workbook: one sheet, one row per displayed caption.
 * Records are sorted with sortForm2Records; captions use filterDisplayPhotoCaptions.
 * A Form 2 with no displayed captions is omitted (no blank row).
 * Filename and File Ref. columns keep the same Tree ID from different PDFs distinguishable.
 */
export const TREE_ID_CAPTIONS_XLSX_FILENAME = 'Form2_TreeID_Photo_Captions.xlsx';
export const TREE_ID_CAPTIONS_SHEET_NAME = '樹木號碼＋相片說明';

const TREE_ID_CAPTION_HEADERS = [
  '樹木號碼 (Dept. Tree ID)',
  '相片說明',
  'Filename 檔名',
  'File Ref. 檔案編號',
];

export function buildTreeIdPhotoCaptionsWorkbookData(records) {
  const list = sortForm2Records(Array.isArray(records) ? records : records ? [records] : []);
  const aoa = [TREE_ID_CAPTION_HEADERS.slice()];
  for (const rec of list) {
    const caps = filterDisplayPhotoCaptions(rec?.photoCaptions || []);
    for (const c of caps) {
      const text = String(c?.caption ?? '').trim();
      if (!text) continue;
      aoa.push([
        cell(rec?.treeId || rec?.tree_id),
        text,
        cell(rec?.filename),
        cell(rec?.file_ref),
      ]);
    }
  }
  return {
    filename: TREE_ID_CAPTIONS_XLSX_FILENAME,
    sheets: [{ name: TREE_ID_CAPTIONS_SHEET_NAME, aoa }],
  };
}
