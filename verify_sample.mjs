#!/usr/bin/env node
/**
 * Verify Form 2 extraction against fixtures/sample-FTA-T0012.pdf
 * Expects: Tree ID FTA-T0012, Height 18, Crown Spread 6, Aggregated DBH 230,
 * Tree Species Michelia x alba, Triage Colour Orange,
 * Date 27/12/2025, Time 09:30, Last Inspection Date 22/10/2024
 */
import { readFileSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const samplePath = process.argv[2] || join(__dirname, 'fixtures', 'sample-FTA-T0012.pdf');

const require = createRequire(import.meta.url);
const pdfjsCandidates = [
  'pdfjs-dist/legacy/build/pdf.mjs',
  pathToFileURL('/tmp/pdfjs-probe/node_modules/pdfjs-dist/legacy/build/pdf.mjs').href,
  pathToFileURL('/tmp/pdfjs-probe/package/legacy/build/pdf.mjs').href,
  pathToFileURL('/tmp/pdfjs-manual/package/legacy/build/pdf.mjs').href,
];

let pdfjsLib;
for (const cand of pdfjsCandidates) {
  try {
    pdfjsLib = await import(cand);
    break;
  } catch {
    // try next
  }
}
if (!pdfjsLib) {
  console.error('Need pdfjs-dist. Run: npm install pdfjs-dist@4.8.69');
  process.exit(2);
}

const {
  extractForm2Metrics,
  extractInspectionFieldsFromFlatText,
  extractMetricsFromFlatText,
  extractTriageColourFromFlatText,
  extractTriageColourFromItems,
  normalizeTriageColour,
  extractTreeSpeciesFromFlatText,
  extractTreeSpeciesFromItems,
  normalizeSpeciesForCompare,
  scientificNameForCompare,
  speciesScientificNamesMatch,
  isExcelSpeciesHeader,
  DAILY_FORM2_LIMIT,
  summarizeDailyOfficerCounts,
  isOverLimitRecord,
  renderDailyQuotaSummaryHtml,
  dailyQuotaExportRows,
  compareDeptTreeIds,
  compareForm2Records,
  sortForm2Records,
  filterDisplayPhotoCaptions,
  filterDisplayCheckedItems,
  normalizeTreeIdKey,
  mergeOldNewByTreeId,
  countForm2FieldDiffs,
  compareAssessmentCheckedScope,
  checkForm2TickConsistency,
  checkPhotoCaptionTickConsistency,
  mitigationRowsToShow,
  buildForm2SearchBlob,
  tokenizeReviewPhrases,
  reviewPhrasesInBlob,
  parseReviewRowsFromText,
  parseReviewRowsFromAoa,
  evaluateReviewFollowUp,
  FORM2_COMPARE_FIELDS,
} = await import(pathToFileURL(join(__dirname, 'form2_extract.mjs')).href);
const {
  buildTargetAssessmentDocx,
  listZipFiles,
  extractZipFile,
  TARGET_ASSESSMENT_DOCX_FILENAME,
} = await import(pathToFileURL(join(__dirname, 'form2_docx.mjs')).href);
const {
  buildTargetAssessmentWorkbookData,
  TARGET_ASSESSMENT_XLSX_FILENAME,
  TARGET_ASSESSMENT_SHEET_NAMES,
} = await import(pathToFileURL(join(__dirname, 'form2_xlsx.mjs')).href);
const {
  buildCheckedItemsWorkbookData,
  CHECKED_ITEMS_XLSX_FILENAME,
  CHECKED_ITEMS_SHEET_NAMES,
  buildTreeIdPhotoCaptionsWorkbookData,
  TREE_ID_CAPTIONS_XLSX_FILENAME,
  TREE_ID_CAPTIONS_SHEET_NAME,
} = await import(pathToFileURL(join(__dirname, 'form2_checked_xlsx.mjs')).href);

function assertEqual(label, got, expected, failures) {
  const ok = got === expected || (typeof expected === 'number' && Number(got) === expected);
  if (!ok) failures.push(`${label}: got ${JSON.stringify(got)}, expected ${JSON.stringify(expected)}`);
}

const failures = [];

const data = new Uint8Array(readFileSync(samplePath));
const result = await extractForm2Metrics(pdfjsLib, data, 'sample-FTA-T0012.pdf');

const expected = {
  treeId: 'FTA-T0012',
  height: 18,
  spread: 6,
  dbh: 230,
  date: '27/12/2025',
  time: '09:30',
  last_insp_date: '22/10/2024',
  triage: 'Orange',
  species: 'Michelia x alba',
};

assertEqual('treeId', result.treeId, expected.treeId, failures);
assertEqual('height', Number(result.height), expected.height, failures);
assertEqual('spread', Number(result.spread), expected.spread, failures);
assertEqual('dbh', Number(result.dbh), expected.dbh, failures);
assertEqual('date', result.date, expected.date, failures);
assertEqual('time', result.time, expected.time, failures);
assertEqual('last_insp_date', result.last_insp_date, expected.last_insp_date, failures);
assertEqual('triage', result.triage, expected.triage, failures);
assertEqual('species', result.species, expected.species, failures);

// Officer / file ref are best-effort but should pass on the sample
assertEqual('officer', result.officer, 'Wong Kwok Leung', failures);
assertEqual('file_ref', result.file_ref, 'FTA-20260123-F2-21026', failures);

function assertRow(prefix, got, expected, failures) {
  for (const [k, v] of Object.entries(expected)) {
    assertEqual(`${prefix}.${k}`, got?.[k], v, failures);
  }
}

// FTA-T0012 Target Assessment summary (2 rows, wrapped Tree Part, next-inspection != completion)
assertEqual('FTA targets count', result.targets?.length, 2, failures);
assertRow('FTA target 1', result.targets?.[0], {
  no: '1',
  description: 'People (pedestrians, facility users, activity participants, etc.)',
  zone: 'Within dripline',
  occupancy: 'Frequent',
  remove: 'N',
  restrict: 'N',
}, failures);
assertRow('FTA target 2', result.targets?.[1], {
  no: '2',
  description: 'Buildings (residential, commercial, school, utility, covered carparks, etc)',
  zone: 'Within 1.5 X Ht.',
  occupancy: 'Constant',
  remove: 'N',
  restrict: 'N',
}, failures);
assertEqual('FTA risks count', result.risks?.length, 2, failures);
assertRow('FTA risk 1', result.risks?.[0], {
  no: '1',
  treePart: 'Main trunk/codominant trunk',
  condition: 'Poor taper with wound on trunk',
  partSize: '230',
  fallDistance: '18',
  failure: 'Possible',
  impact: 'Medium',
  failureAndImpact: 'Unlikely',
  consequences: 'Severe',
  riskRating: 'Low',
}, failures);
assertRow('FTA risk 2', result.risks?.[1], {
  no: '2',
  treePart: 'Main trunk/codominant trunk',
  condition: 'Poor taper with wound on trunk',
  partSize: '230',
  fallDistance: '18',
  failure: 'Possible',
  impact: 'High',
  failureAndImpact: 'Somewhat likely',
  consequences: 'Minor',
  riskRating: 'Low',
}, failures);
assertEqual('FTA mitigations count', result.mitigations?.length, 2, failures);
assertRow('FTA mitigation 1', result.mitigations?.[0], {
  no: '1',
  treePart: 'Main trunk/codominant trunk',
  measures: 'Others 其他 : Defect was insignificant. No mitigation is required.',
  completionDate: '27/12/2025',
  residualRisk: 'Low',
}, failures);
assertRow('FTA mitigation 2', result.mitigations?.[1], {
  no: '2',
  treePart: 'Main trunk/codominant trunk',
  measures: 'Others 其他 : Defect was insignificant. No mitigation is required.',
  completionDate: '27/12/2025',
  residualRisk: 'Low',
}, failures);
assertEqual(
  'FTA notes',
  result.notes,
  'Tree is generally fair in health and structure condition. No observable defect found that pose high potential risk to public. No remedial action is required at the time of inspection. Tree maintenance works will be deployed when necessary upon monthly tree inspection.',
  failures
);
assertEqual('FTA overall tree risk', result.overallTreeRisk, 'Low', failures);
assertEqual('FTA overall residual risk', result.overallResidualRisk, 'Low', failures);
assertEqual('FTA next inspection', result.nextInspectionDate, '27/12/2026', failures);
assertEqual('FTA next inspection is not completion date', result.nextInspectionDate === '27/12/2025', false, failures);

const otPath = process.env.OT_SAMPLE || '/workspace/form2-sample-OT-T0015.pdf';
let otResult = null;
if (!existsSync(otPath)) {
  failures.push(`OT sample missing: ${otPath}`);
} else {
  const otData = new Uint8Array(readFileSync(otPath));
  otResult = await extractForm2Metrics(pdfjsLib, otData, 'form2-sample-OT-T0015.pdf');
  assertEqual('OT treeId', otResult.treeId, 'OT-T0015', failures);
  assertEqual('OT species', otResult.species, 'Aleurites moluccana', failures);
  assertEqual('OT officer', otResult.officer, 'CHENG Long Hei', failures);
  assertEqual('OT date', otResult.date, '05/10/2026', failures);
  assertEqual('OT time', otResult.time, '12:00', failures);
  assertEqual('OT file_ref', otResult.file_ref, 'OT-20261026-F2-24774', failures);
  assertEqual('OT targets count', otResult.targets?.length, 3, failures);
  assertRow('OT target 1', otResult.targets?.[0], {
    no: '1',
    description: 'People (pedestrians, facility users, activity participants, etc.)',
    zone: 'Within dripline',
    occupancy: 'Frequent',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertRow('OT target 2', otResult.targets?.[1], {
    no: '2',
    description: 'Buildings (residential, commercial, school, utility, covered carparks, etc)',
    zone: 'Within 1.5 X Ht.',
    occupancy: 'Constant',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertRow('OT target 3', otResult.targets?.[2], {
    no: '3',
    description: 'Minor public road/village road (1 lane)',
    zone: 'Within dripline',
    occupancy: 'Constant',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertEqual('OT risks count', otResult.risks?.length, 3, failures);
  assertRow('OT risk 1', otResult.risks?.[0], {
    no: '1',
    treePart: 'Whole Tree',
    condition: 'Restricted root',
    partSize: '280',
    fallDistance: '10',
    failure: 'Possible',
    impact: 'Medium',
    failureAndImpact: 'Unlikely',
    consequences: 'Significant',
    riskRating: 'Low',
  }, failures);
  assertRow('OT risk 2', otResult.risks?.[1], {
    no: '2',
    treePart: 'Whole Tree',
    condition: 'Restricted root',
    partSize: '280',
    fallDistance: '10',
    failure: 'Possible',
    impact: 'High',
    failureAndImpact: 'Somewhat likely',
    consequences: 'Minor',
    riskRating: 'Low',
  }, failures);
  assertRow('OT risk 3', otResult.risks?.[2], {
    no: '3',
    treePart: 'Whole Tree',
    condition: 'Restricted root',
    partSize: '280',
    fallDistance: '10',
    failure: 'Possible',
    impact: 'High',
    failureAndImpact: 'Somewhat likely',
    consequences: 'Minor',
    riskRating: 'Low',
  }, failures);
  assertEqual('OT mitigations count', otResult.mitigations?.length, 3, failures);
  for (const i of [0, 1, 2]) {
    assertRow(`OT mitigation ${i + 1}`, otResult.mitigations?.[i], {
      no: String(i + 1),
      treePart: 'Whole Tree',
      measures: 'Others 其他 : Reinspection within 12 months',
      completionDate: '04/10/2027',
      residualRisk: 'Low',
    }, failures);
  }
  assertEqual(
    'OT notes',
    otResult.notes,
    'The foliage colour, density and size were normal at the time of inspection. No obvious root plate movement or split at main union was identified. No observable defect found that poses high potential risk to public, no mitigation is required. Reinspection within 12 months.',
    failures
  );
  assertEqual('OT overall tree risk', otResult.overallTreeRisk, 'Low', failures);
  assertEqual('OT overall residual risk', otResult.overallResidualRisk, 'Low', failures);
  assertEqual('OT next inspection', otResult.nextInspectionDate, '04/10/2027', failures);
  assertEqual('OT-T0015 triage still Orange', otResult.triage, 'Orange', failures);
}

const ot0007Path = process.env.OT0007_SAMPLE || '/workspace/form2-sample-OT-T0007.pdf';
let ot0007Result = null;
if (!existsSync(ot0007Path)) {
  failures.push(`OT-T0007 sample missing: ${ot0007Path}`);
} else {
  const ot0007Data = new Uint8Array(readFileSync(ot0007Path));
  ot0007Result = await extractForm2Metrics(pdfjsLib, ot0007Data, 'form2-sample-OT-T0007.pdf');
  assertEqual('OT-T0007 treeId', ot0007Result.treeId, 'OT-T0007', failures);
  assertEqual('OT-T0007 species', ot0007Result.species, 'Aleurites moluccana', failures);
  assertEqual('OT-T0007 officer', ot0007Result.officer, 'YIP Chun Yan', failures);
  assertEqual('OT-T0007 date', ot0007Result.date, '28/10/2026', failures);
  assertEqual('OT-T0007 time', ot0007Result.time, '09:05', failures);
  assertEqual('OT-T0007 last_insp_date', ot0007Result.last_insp_date, '19/11/2025', failures);
  assertEqual('OT-T0007 date is not last inspection', ot0007Result.date === '19/11/2025', false, failures);
  assertEqual('OT-T0007 file_ref', ot0007Result.file_ref, 'OT-20261026-F2-24766', failures);
  assertEqual('OT-T0007 height', Number(ot0007Result.height), 7, failures);
  assertEqual('OT-T0007 spread', Number(ot0007Result.spread), 4, failures);
  assertEqual('OT-T0007 dbh', Number(ot0007Result.dbh), 290, failures);
  assertEqual('OT-T0007 triage', ot0007Result.triage, 'No Triage colour', failures);
  assertEqual('OT-T0007 targets count', ot0007Result.targets?.length, 3, failures);
  assertRow('OT-T0007 target 1', ot0007Result.targets?.[0], {
    no: '1',
    description: 'People (pedestrians, facility users, activity participants, etc.)',
    zone: 'Within dripline',
    occupancy: 'Frequent',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertRow('OT-T0007 target 2', ot0007Result.targets?.[1], {
    no: '2',
    description: 'Urban paths, pedestrian walkways, etc',
    zone: 'Within dripline',
    occupancy: 'Constant',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertRow('OT-T0007 target 3', ot0007Result.targets?.[2], {
    no: '3',
    description: 'Minor public road/village road (1 lane)',
    zone: 'Within dripline',
    occupancy: 'Constant',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertEqual('OT-T0007 risks count', ot0007Result.risks?.length, 3, failures);
  assertRow('OT-T0007 risk 1', ot0007Result.risks?.[0], {
    no: '1',
    treePart: 'Whole Tree',
    condition: 'Root restriction',
    partSize: '290',
    fallDistance: '7',
    failure: 'Possible',
    impact: 'Medium',
    failureAndImpact: 'Unlikely',
    consequences: 'Severe',
    riskRating: 'Low',
  }, failures);
  assertRow('OT-T0007 risk 2', ot0007Result.risks?.[1], {
    no: '2',
    treePart: 'Whole Tree',
    condition: 'Root restriction',
    partSize: '290',
    fallDistance: '7',
    failure: 'Possible',
    impact: 'High',
    failureAndImpact: 'Somewhat likely',
    consequences: 'Minor',
    riskRating: 'Low',
  }, failures);
  assertRow('OT-T0007 risk 3', ot0007Result.risks?.[2], {
    no: '3',
    treePart: 'Whole Tree',
    condition: 'Root restriction',
    partSize: '290',
    fallDistance: '7',
    failure: 'Possible',
    impact: 'High',
    failureAndImpact: 'Somewhat likely',
    consequences: 'Minor',
    riskRating: 'Low',
  }, failures);
  assertEqual('OT-T0007 mitigations count', ot0007Result.mitigations?.length, 3, failures);
  for (const i of [0, 1, 2]) {
    assertRow(`OT-T0007 mitigation ${i + 1}`, ot0007Result.mitigations?.[i], {
      no: String(i + 1),
      treePart: 'Whole Tree',
      measures: 'Others 其他 : Reinspection within 12 months',
      completionDate: '27/10/2027',
      residualRisk: 'Low',
    }, failures);
  }
  assertEqual(
    'OT-T0007 notes',
    ot0007Result.notes,
    'Restricted root was observed. The foliage colour, density and size were normal at the time of inspection. No obvious root plate movement or split at main union was identified. No observable defect found that poses high potential risk to public, no mitigation is required. Reinspection within 12 months.',
    failures
  );
  assertEqual('OT-T0007 overall tree risk', ot0007Result.overallTreeRisk, 'Low', failures);
  assertEqual('OT-T0007 overall residual risk', ot0007Result.overallResidualRisk, 'Low', failures);
  assertEqual('OT-T0007 next inspection', ot0007Result.nextInspectionDate, '27/10/2027', failures);
  assertEqual('OT-T0007 next is not last inspection', ot0007Result.nextInspectionDate === '19/11/2025', false, failures);
  assertEqual('OT-T0007 next is not 19/11/2026', ot0007Result.nextInspectionDate === '19/11/2026', false, failures);
}

const ot0009Path = process.env.OT0009_SAMPLE || '/workspace/form2-sample-OT-T0009.pdf';
let ot0009Result = null;
if (!existsSync(ot0009Path)) {
  failures.push(`OT-T0009 sample missing: ${ot0009Path}`);
} else {
  const ot0009Data = new Uint8Array(readFileSync(ot0009Path));
  ot0009Result = await extractForm2Metrics(pdfjsLib, ot0009Data, 'form2-sample-OT-T0009.pdf');
  assertEqual('OT-T0009 treeId', ot0009Result.treeId, 'OT-T0009', failures);
  assertEqual('OT-T0009 species', ot0009Result.species, 'Aleurites moluccana', failures);
  assertEqual('OT-T0009 triage', ot0009Result.triage, 'Orange', failures);
  assertEqual('OT-T0009 officer', ot0009Result.officer, 'YIP Chun Yan', failures);
  assertEqual('OT-T0009 date', ot0009Result.date, '28/10/2026', failures);
  assertEqual('OT-T0009 time', ot0009Result.time, '10:15', failures);
  assertEqual('OT-T0009 last_insp_date', ot0009Result.last_insp_date, '19/11/2025', failures);
  assertEqual('OT-T0009 date is not last inspection', ot0009Result.date === '19/11/2025', false, failures);
  assertEqual('OT-T0009 file_ref', ot0009Result.file_ref, 'OT-20261026-F2-24768', failures);
  assertEqual('OT-T0009 height', Number(ot0009Result.height), 12, failures);
  assertEqual('OT-T0009 spread', Number(ot0009Result.spread), 7, failures);
  assertEqual('OT-T0009 dbh', Number(ot0009Result.dbh), 450, failures);
  assertEqual('OT-T0009 targets count', ot0009Result.targets?.length, 3, failures);
  assertEqual(
    'OT-T0009 has no Buildings target',
    (ot0009Result.targets || []).some((t) => /Buildings/i.test(t.description || '')),
    false,
    failures
  );
  assertRow('OT-T0009 target 1', ot0009Result.targets?.[0], {
    no: '1',
    description: 'People (pedestrians, facility users, activity participants, etc.)',
    zone: 'Within dripline',
    occupancy: 'Frequent',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertRow('OT-T0009 target 2', ot0009Result.targets?.[1], {
    no: '2',
    description: 'Urban parks/seating out area/recreation site',
    zone: 'Within 1.5 X Ht.',
    occupancy: 'Constant',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertRow('OT-T0009 target 3', ot0009Result.targets?.[2], {
    no: '3',
    description: 'Minor public road/village road (1 lane)',
    zone: 'Within dripline',
    occupancy: 'Constant',
    remove: 'N',
    restrict: 'N',
  }, failures);
  assertEqual('OT-T0009 risks count', ot0009Result.risks?.length, 3, failures);
  assertRow('OT-T0009 risk 1', ot0009Result.risks?.[0], {
    no: '1',
    treePart: 'Large branch (diamenter over 200 mm)',
    condition: 'Co-dominant branches',
    partSize: '210',
    fallDistance: '6',
    failure: 'Possible',
    impact: 'Medium',
    failureAndImpact: 'Unlikely',
    consequences: 'Significant',
    riskRating: 'Low',
  }, failures);
  assertRow('OT-T0009 risk 2', ot0009Result.risks?.[1], {
    no: '2',
    treePart: 'Large branch (diamenter over 200 mm)',
    condition: 'Co-dominant branches',
    partSize: '210',
    fallDistance: '6',
    failure: 'Possible',
    impact: 'High',
    failureAndImpact: 'Somewhat likely',
    consequences: 'Minor',
    riskRating: 'Low',
  }, failures);
  assertRow('OT-T0009 risk 3', ot0009Result.risks?.[2], {
    no: '3',
    treePart: 'Large branch (diamenter over 200 mm)',
    condition: 'Co-dominant branches',
    partSize: '210',
    fallDistance: '6',
    failure: 'Possible',
    impact: 'High',
    failureAndImpact: 'Somewhat likely',
    consequences: 'Minor',
    riskRating: 'Low',
  }, failures);
  assertEqual('OT-T0009 keeps diamenter typo', ot0009Result.risks?.[0]?.treePart?.includes('diamenter'), true, failures);
  assertEqual('OT-T0009 mitigations count', ot0009Result.mitigations?.length, 3, failures);
  for (const i of [0, 1, 2]) {
    assertRow(`OT-T0009 mitigation ${i + 1}`, ot0009Result.mitigations?.[i], {
      no: String(i + 1),
      treePart: 'Large branch (diamenter over 200 mm)',
      measures: 'Others 其他 : Reinspection within 12 months',
      completionDate: '27/10/2027',
      residualRisk: 'Low',
    }, failures);
  }
  assertEqual(
    'OT-T0009 notes',
    ot0009Result.notes,
    'The co-dominant bifurcation had a wide angle between the leaders, no apparent of bark inclusion was identified. Significant wound wood production was noted around the old wound, which provided additional strength for compensating the strength loss and for compartmentalization. Restricted root was observed. No observable defect found that poses high potential risk to public, no mitigation is required. Reinspection within 12 months.',
    failures
  );
  assertEqual('OT-T0009 overall tree risk', ot0009Result.overallTreeRisk, 'Low', failures);
  assertEqual('OT-T0009 overall residual risk', ot0009Result.overallResidualRisk, 'Low', failures);
  assertEqual('OT-T0009 next inspection', ot0009Result.nextInspectionDate, '27/10/2027', failures);
  assertEqual('OT-T0009 next is not last inspection', ot0009Result.nextInspectionDate === '19/11/2025', false, failures);
  assertEqual('OT-T0009 next is not 19/11/2026', ot0009Result.nextInspectionDate === '19/11/2026', false, failures);
}

// Dept. Tree ID natural / numeric sort
assertEqual('OT-T0007 < OT-T0009', compareDeptTreeIds('OT-T0007', 'OT-T0009') < 0, true, failures);
assertEqual('OT-T0009 < OT-T0015 numeric not string', compareDeptTreeIds('OT-T0009', 'OT-T0015') < 0, true, failures);
assertEqual('OT-T0007 < OT-T0015', compareDeptTreeIds('OT-T0007', 'OT-T0015') < 0, true, failures);
assertEqual('OT-T9 < OT-T15 numeric (string sort would be wrong)', compareDeptTreeIds('OT-T9', 'OT-T15') < 0, true, failures);
assertEqual('plain string sort puts OT-T15 before OT-T9', 'OT-T9' < 'OT-T15', false, failures);
assertEqual('OT-T0009 < OT-T00015 numeric (unequal padding)', compareDeptTreeIds('OT-T0009', 'OT-T00015') < 0, true, failures);
assertEqual('plain string sort puts OT-T00015 before OT-T0009', 'OT-T0009' < 'OT-T00015', false, failures);
assertEqual('FTA-T0012 prefix before OT-T0007', compareDeptTreeIds('FTA-T0012', 'OT-T0007') < 0, true, failures);
assertEqual('prefix compare is case-insensitive', compareDeptTreeIds('ot-t0007', 'OT-T0009') < 0, true, failures);

const sortedIds = sortForm2Records([
  { treeId: 'OT-T0015', filename: 'c.pdf' },
  { treeId: 'OT-T0007', filename: 'a.pdf' },
  { treeId: 'OT-T0009', filename: 'b.pdf' },
]).map((r) => r.treeId);
assertEqual('sort 7 < 9 < 15', sortedIds.join(','), 'OT-T0007,OT-T0009,OT-T0015', failures);

const sameIdByDate = sortForm2Records([
  { treeId: 'OT-T0007', date: '28/10/2026', filename: 'later.pdf' },
  { treeId: 'OT-T0007', date: '19/11/2025', filename: 'earlier.pdf' },
]);
assertEqual('same Tree ID earlier date first', sameIdByDate[0].filename, 'earlier.pdf', failures);
assertEqual('same Tree ID later date second', sameIdByDate[1].filename, 'later.pdf', failures);
assertEqual('same Tree ID not merged', sameIdByDate.length, 2, failures);

const sameIdByName = sortForm2Records([
  { treeId: 'OT-T0007', date: '28/10/2026', filename: 'b.pdf' },
  { treeId: 'OT-T0007', date: '28/10/2026', filename: 'a.pdf' },
]);
assertEqual('same Tree ID then filename', sameIdByName[0].filename, 'a.pdf', failures);

const missingLast = sortForm2Records([
  { treeId: '', filename: 'z-missing.pdf' },
  { treeId: 'Unknown', filename: 'y-unknown.pdf' },
  { filename: 'x-no-id.pdf' },
  { treeId: 'OT-T0007', filename: 'a.pdf' },
]);
assertEqual('missing Tree ID last: first is OT-T0007', missingLast[0].treeId, 'OT-T0007', failures);
assertEqual('missing Tree ID last: usable count', missingLast.filter((r) => r.treeId === 'OT-T0007').length, 1, failures);
assertEqual('missing dates last among same id', sortForm2Records([
  { treeId: 'OT-T0007', date: '', filename: 'no-date.pdf' },
  { treeId: 'OT-T0007', date: '28/10/2026', filename: 'dated.pdf' },
])[0].filename, 'dated.pdf', failures);

const origOrder = [
  { treeId: 'OT-T0015', filename: 'c.pdf' },
  { treeId: 'OT-T0007', filename: 'a.pdf' },
];
const sortedCopy = sortForm2Records(origOrder);
assertEqual('sortForm2Records does not mutate input', origOrder[0].treeId, 'OT-T0015', failures);
assertEqual('sortForm2Records returns new array', sortedCopy[0].treeId, 'OT-T0007', failures);

const mixedPrefix = sortForm2Records([
  { treeId: 'OT-T0007', filename: 'ot.pdf' },
  { treeId: 'FTA-T0012', filename: 'fta.pdf' },
  { treeId: 'OT-T0015', filename: 'ot15.pdf' },
]).map((r) => r.treeId);
assertEqual('FTA then OT numeric', mixedPrefix.join(','), 'FTA-T0012,OT-T0007,OT-T0015', failures);

if (result && otResult && ot0007Result && ot0009Result) {
  const liveSorted = sortForm2Records([otResult, result, ot0009Result, ot0007Result]).map((r) => r.treeId);
  assertEqual('live sample sort FTA, 0007, 0009, 0015', liveSorted.join(','), 'FTA-T0012,OT-T0007,OT-T0009,OT-T0015', failures);
}

const docxRecords = [result, otResult, ot0007Result, ot0009Result].filter(Boolean).map((r) => ({ ...r, filename: r.treeId + '.pdf' }));
const docxBuf = buildTargetAssessmentDocx(docxRecords);
assertEqual('docx filename', TARGET_ASSESSMENT_DOCX_FILENAME, 'Form2_Target_Assessment_Summary.docx', failures);
assertEqual('docx magic PK', String.fromCharCode(docxBuf[0], docxBuf[1]), 'PK', failures);
const zipNames = listZipFiles(docxBuf);
assertEqual('docx has document.xml', zipNames.includes('word/document.xml'), true, failures);
const docXml = new TextDecoder().decode(extractZipFile(docxBuf, 'word/document.xml'));
assertEqual('docx xml has FTA-T0012', docXml.includes('FTA-T0012'), true, failures);
if (otResult) assertEqual('docx xml has OT-T0015', docXml.includes('OT-T0015'), true, failures);
if (ot0007Result) {
  assertEqual('docx xml has OT-T0007', docXml.includes('OT-T0007'), true, failures);
  assertEqual('docx xml has No Triage colour', docXml.includes('No Triage colour'), true, failures);
}
if (ot0009Result) {
  assertEqual('docx xml has OT-T0009', docXml.includes('OT-T0009'), true, failures);
  assertEqual('docx xml keeps diamenter typo', docXml.includes('diamenter'), true, failures);
}
assertEqual('docx xml has notes table content or notes heading', docXml.includes('Notes'), true, failures);
assertEqual('docx xml has triage field', docXml.includes('Triage Colour'), true, failures);
assertEqual('docx xml has height field', docXml.includes('Tree Height (m)'), true, failures);
if (result && otResult && ot0007Result && ot0009Result) {
  const iFta = docXml.indexOf('FTA-T0012');
  const i7 = docXml.indexOf('OT-T0007');
  const i9 = docXml.indexOf('OT-T0009');
  const i15 = docXml.indexOf('OT-T0015');
  assertEqual('docx sorts FTA before OT-T0007', iFta >= 0 && iFta < i7, true, failures);
  assertEqual('docx sorts OT-T0007 before OT-T0009', i7 >= 0 && i7 < i9, true, failures);
  assertEqual('docx sorts OT-T0009 before OT-T0015', i9 >= 0 && i9 < i15, true, failures);
}

function sheetAoa(wb, name) {
  return wb.sheets.find((s) => s.name === name)?.aoa || [];
}
function colIndex(aoa, header) {
  return (aoa[0] || []).indexOf(header);
}
function sheetRows(aoa, treeId, filename) {
  const idCol = colIndex(aoa, 'Dept. Tree ID 部門樹木編號');
  const fnCol = colIndex(aoa, 'Filename 檔名');
  return aoa.slice(1).filter((r) => r[idCol] === treeId && (filename == null || r[fnCol] === filename));
}
function cellAt(row, aoa, header) {
  return row?.[colIndex(aoa, header)];
}

assertEqual('xlsx filename constant', TARGET_ASSESSMENT_XLSX_FILENAME, 'Form2_Target_Assessment_Summary.xlsx', failures);

const xlsxInput = [otResult, result, ot0009Result, ot0007Result].filter(Boolean).map((r) => ({
  ...r,
  filename: `${r.treeId}.pdf`,
}));
const xlsxWb = buildTargetAssessmentWorkbookData(xlsxInput);
assertEqual('xlsx sheet count', xlsxWb.sheets.length, 4, failures);
assertEqual('xlsx sheet 1 name', xlsxWb.sheets[0].name, TARGET_ASSESSMENT_SHEET_NAMES.summary, failures);
assertEqual('xlsx sheet 2 name', xlsxWb.sheets[1].name, 'Target Assessment', failures);
assertEqual('xlsx sheet 3 name', xlsxWb.sheets[2].name, 'Risk Categorisation', failures);
assertEqual('xlsx sheet 4 name', xlsxWb.sheets[3].name, 'Mitigation Measures', failures);
assertEqual('xlsx filename in payload', xlsxWb.filename, 'Form2_Target_Assessment_Summary.xlsx', failures);

const summaryAoa = sheetAoa(xlsxWb, '摘要');
const targetAoa = sheetAoa(xlsxWb, 'Target Assessment');
const riskAoa = sheetAoa(xlsxWb, 'Risk Categorisation');
const mitAoa = sheetAoa(xlsxWb, 'Mitigation Measures');
const summaryIds = summaryAoa.slice(1).map((r) => r[colIndex(summaryAoa, 'Dept. Tree ID 部門樹木編號')]);
if (result && otResult && ot0007Result && ot0009Result) {
  assertEqual('xlsx summary sort FTA, 0007, 0009, 0015', summaryIds.join(','), 'FTA-T0012,OT-T0007,OT-T0009,OT-T0015', failures);
}

const origFirst = xlsxInput[0]?.treeId;
assertEqual('xlsx builder does not mutate input order', origFirst, xlsxInput[0] && (otResult ? 'OT-T0015' : origFirst), failures);

if (result) {
  const ftaFn = 'FTA-T0012.pdf';
  const fta = sheetRows(summaryAoa, 'FTA-T0012', ftaFn)[0];
  assertEqual('xlsx FTA one summary row', sheetRows(summaryAoa, 'FTA-T0012', ftaFn).length, 1, failures);
  assertEqual('xlsx FTA height', Number(cellAt(fta, summaryAoa, 'Tree Height (m) 樹高')), 18, failures);
  assertEqual('xlsx FTA spread', Number(cellAt(fta, summaryAoa, 'Crown Spread (m) 樹冠闊度')), 6, failures);
  assertEqual('xlsx FTA dbh', Number(cellAt(fta, summaryAoa, 'Aggregated DBH (mm)')), 230, failures);
  assertEqual('xlsx FTA species', cellAt(fta, summaryAoa, 'Tree Species 樹種'), 'Michelia x alba', failures);
  assertEqual('xlsx FTA triage', cellAt(fta, summaryAoa, 'Triage Colour 分流顏色'), 'Orange', failures);
  assertEqual('xlsx FTA officer', cellAt(fta, summaryAoa, 'Inspection Officer 巡查人員'), 'Wong Kwok Leung', failures);
  assertEqual('xlsx FTA datetime', cellAt(fta, summaryAoa, 'Date and Time of Inspection 巡查日期及時間'), '27/12/2025 09:30', failures);
  assertEqual('xlsx FTA last insp', cellAt(fta, summaryAoa, 'Last Inspection Date 上次巡查日期'), '22/10/2024', failures);
  assertEqual('xlsx FTA file ref', cellAt(fta, summaryAoa, 'File Ref. 檔案編號'), 'FTA-20260123-F2-21026', failures);
  assertEqual('xlsx FTA next insp', cellAt(fta, summaryAoa, 'Next inspection date 下次檢查日期'), '27/12/2026', failures);
  assertEqual('xlsx FTA overall tree', cellAt(fta, summaryAoa, 'Overall tree risk rating 綜合樹木風險'), 'Low', failures);
  assertEqual('xlsx FTA overall residual', cellAt(fta, summaryAoa, 'Overall residual risk 綜合剩餘風險'), 'Low', failures);
  assertEqual(
    'xlsx FTA notes full',
    cellAt(fta, summaryAoa, 'Notes 說明、註解、描述及補充資料'),
    'Tree is generally fair in health and structure condition. No observable defect found that pose high potential risk to public. No remedial action is required at the time of inspection. Tree maintenance works will be deployed when necessary upon monthly tree inspection.',
    failures
  );
  assertEqual('xlsx FTA target rows', sheetRows(targetAoa, 'FTA-T0012', ftaFn).length, 2, failures);
  assertEqual('xlsx FTA risk rows', sheetRows(riskAoa, 'FTA-T0012', ftaFn).length, 2, failures);
  assertEqual('xlsx FTA mitigation rows', sheetRows(mitAoa, 'FTA-T0012', ftaFn).length, 2, failures);
  const ftaT1 = sheetRows(targetAoa, 'FTA-T0012', ftaFn)[0];
  assertEqual('xlsx FTA target 1 desc', cellAt(ftaT1, targetAoa, '目標物的描述 Target Description'), 'People (pedestrians, facility users, activity participants, etc.)', failures);
}

if (ot0007Result) {
  const fn = 'OT-T0007.pdf';
  const row = sheetRows(summaryAoa, 'OT-T0007', fn)[0];
  assertEqual('xlsx OT-T0007 officer', cellAt(row, summaryAoa, 'Inspection Officer 巡查人員'), 'YIP Chun Yan', failures);
  assertEqual('xlsx OT-T0007 date', cellAt(row, summaryAoa, 'Inspection Date 巡查日期'), '28/10/2026', failures);
  assertEqual('xlsx OT-T0007 datetime has date', String(cellAt(row, summaryAoa, 'Date and Time of Inspection 巡查日期及時間')).includes('28/10/2026'), true, failures);
  assertEqual('xlsx OT-T0007 file ref', cellAt(row, summaryAoa, 'File Ref. 檔案編號'), 'OT-20261026-F2-24766', failures);
  assertEqual('xlsx OT-T0007 triage', cellAt(row, summaryAoa, 'Triage Colour 分流顏色'), 'No Triage colour', failures);
  const notes = cellAt(row, summaryAoa, 'Notes 說明、註解、描述及補充資料') || '';
  assertEqual('xlsx OT-T0007 notes start', notes.startsWith('Restricted root'), true, failures);
  const trows = sheetRows(targetAoa, 'OT-T0007', fn);
  assertEqual('xlsx OT-T0007 target count', trows.length, 3, failures);
  const descs = trows.map((r) => cellAt(r, targetAoa, '目標物的描述 Target Description'));
  assertEqual('xlsx OT-T0007 middle Urban paths', descs[1], 'Urban paths, pedestrian walkways, etc', failures);
  assertEqual('xlsx OT-T0007 risk count', sheetRows(riskAoa, 'OT-T0007', fn).length, 3, failures);
  assertEqual('xlsx OT-T0007 mitigation count', sheetRows(mitAoa, 'OT-T0007', fn).length, 3, failures);
}

if (ot0009Result) {
  const fn = 'OT-T0009.pdf';
  const row = sheetRows(summaryAoa, 'OT-T0009', fn)[0];
  assertEqual('xlsx OT-T0009 file ref', cellAt(row, summaryAoa, 'File Ref. 檔案編號'), 'OT-20261026-F2-24768', failures);
  const trows = sheetRows(targetAoa, 'OT-T0009', fn);
  assertEqual('xlsx OT-T0009 target count', trows.length, 3, failures);
  const descs = trows.map((r) => String(cellAt(r, targetAoa, '目標物的描述 Target Description') || ''));
  assertEqual('xlsx OT-T0009 no Buildings target', descs.some((d) => /Buildings/i.test(d)), false, failures);
  const rrows = sheetRows(riskAoa, 'OT-T0009', fn);
  const parts = rrows.map((r) => String(cellAt(r, riskAoa, '樹木部分 Tree Part') || ''));
  assertEqual('xlsx OT-T0009 keeps diamenter typo', parts.some((p) => p.includes('Large branch (diamenter over 200 mm)')), true, failures);
}

if (ot0007Result) {
  const dupWb = buildTargetAssessmentWorkbookData([
    { ...ot0007Result, filename: 'a.pdf' },
    { ...ot0007Result, filename: 'b.pdf' },
  ]);
  const dupSummary = sheetAoa(dupWb, '摘要');
  const dupTargets = sheetAoa(dupWb, 'Target Assessment');
  assertEqual('xlsx same Tree ID not merged', sheetRows(dupSummary, 'OT-T0007').length, 2, failures);
  assertEqual('xlsx same Tree ID distinct filenames', sheetRows(dupSummary, 'OT-T0007', 'a.pdf').length === 1 && sheetRows(dupSummary, 'OT-T0007', 'b.pdf').length === 1, true, failures);
  assertEqual('xlsx same Tree ID child rows not merged', sheetRows(dupTargets, 'OT-T0007').length, 6, failures);
}

// Empty child tables are omitted (header only) — consistent approach
const emptyChild = buildTargetAssessmentWorkbookData([
  { treeId: 'OT-T0001', filename: 'empty.pdf', targets: [], risks: [], mitigations: [], notes: '' },
]);
assertEqual('xlsx empty targets omit data rows', sheetAoa(emptyChild, 'Target Assessment').length, 1, failures);

// Flat-text fallbacks: both orders, and pdf.js order where time sits in (hr)(min) boxes
const flatCases = [
  {
    name: 'label then date time',
    text: 'Date and Time of Inspection 27/12/2025 09 30 Last Inspection Date 22/10/2024 Inspection Time Spent 0.5 hr Inspection Frequency 12 months',
  },
  {
    name: 'date time then label',
    text: '27/12/2025 09 30 Date and Time of Inspection 22/10/2024 Last Inspection Date',
  },
  {
    name: 'pdf.js order with (hr)(min) boxes',
    text: 'Date and Time of Inspection 巡查日期及時間 27/12/2025 Last Inspection Date 上次巡查日期 22/10/2024 (dd/mm/yyyy) (dd/mm/yyyy) (hr) 09 30 (min) Inspection Time Spent 是次巡查所用時間 0.5 hr Inspection Frequency 巡查週期 12 months',
  },
  {
    name: 'colon time after date',
    text: 'Date and Time of Inspection 27/12/2025 9:30 Last Inspection Date 22/10/2024',
  },
];

for (const c of flatCases) {
  const got = extractInspectionFieldsFromFlatText(c.text);
  assertEqual(`${c.name} date`, got.date, '27/12/2025', failures);
  assertEqual(`${c.name} time`, got.time, '09:30', failures);
  assertEqual(`${c.name} last_insp_date`, got.last_insp_date, '22/10/2024', failures);
}

// Metrics flat fallback must still read 18/6/230 in pdf.js order
const metricFlat = extractMetricsFromFlatText(
  '18 Tree Height(m) 6 Crown Spread(m) 1 No. of Trunk(s) 230 Aggregated DBH (mm) FTA-T0012'
);
assertEqual('flat metrics height', Number(metricFlat.height), 18, failures);
assertEqual('flat metrics spread', Number(metricFlat.spread), 6, failures);
assertEqual('flat metrics dbh', Number(metricFlat.dbh), 230, failures);

assertEqual('normalize orange', normalizeTriageColour('orange'), 'Orange', failures);
assertEqual('normalize NIL', normalizeTriageColour('nil'), 'NIL', failures);
assertEqual('normalize reject nearby', normalizeTriageColour('Aggregated'), '', failures);
assertEqual('normalize No Triage colour', normalizeTriageColour('No Triage colour'), 'No Triage colour', failures);
assertEqual('normalize no triage colour spacing/case', normalizeTriageColour('  NO   TRIAGE  COLOR '), 'No Triage colour', failures);
assertEqual('normalize 沒有分流顏色', normalizeTriageColour('沒有分流顏色'), 'No Triage colour', failures);
assertEqual('normalize reject lone No', normalizeTriageColour('No'), '', failures);
assertEqual('normalize reject Triage', normalizeTriageColour('Triage'), '', failures);

const triageFlatCases = [
  {
    name: 'label then colour',
    text: 'Triage Colour Orange Tree Height',
  },
  {
    name: 'pdf.js order with fields between label and colour',
    text: '230 Triage Colour 分流顏色 202002800062143 1 Aggregated DBH (mm) 總胸徑(毫米) Dept. Tree ID 部門樹木編號 FTA-T0012 Orange 18 Tree Height(m)',
  },
  {
    name: 'colour then label',
    text: 'Orange Triage Colour 分流顏色',
  },
  {
    name: 'chinese label then colour',
    text: '分流顏色 Orange Tree Species',
  },
];
for (const c of triageFlatCases) {
  assertEqual(`${c.name} triage`, extractTriageColourFromFlatText(c.text), 'Orange', failures);
}

assertEqual(
  'flat no triage after label',
  extractTriageColourFromFlatText('Triage Colour 分流顏色 No Triage colour Tree Height'),
  'No Triage colour',
  failures
);
assertEqual(
  'flat no triage before label',
  extractTriageColourFromFlatText('No Triage colour Triage Colour 分流顏色'),
  'No Triage colour',
  failures
);
assertEqual(
  'items no triage single token',
  extractTriageColourFromItems([
    { str: 'Triage Colour', x: 472, y: 652.76 },
    { str: '分流顏色', x: 472, y: 647.49 },
    { str: 'No Triage colour', x: 542, y: 650.13, w: 40 },
  ]),
  'No Triage colour',
  failures
);
assertEqual(
  'items no triage split tokens',
  extractTriageColourFromItems([
    { str: 'Triage Colour', x: 472, y: 652.76 },
    { str: '分流顏色', x: 472, y: 647.49 },
    { str: 'No', x: 542, y: 650.13 },
    { str: 'Triage', x: 555, y: 650.13 },
    { str: 'colour', x: 580, y: 650.13 },
  ]),
  'No Triage colour',
  failures
);

assertEqual('normalize species whitespace', normalizeSpeciesForCompare('  Michelia   x  alba '), 'Michelia x alba', failures);
assertEqual('normalize keeps capitalization', normalizeSpeciesForCompare('Delonix regia/鳳凰木'), 'Delonix regia/鳳凰木', failures);

const speciesMatchCases = [
  ['Delonix regia', 'Delonix regia/鳳凰木'],
  ['Ficus microcarpa', 'Ficus microcarpa/榕樹(細葉榕)'],
  ['Terminalia catappa', 'Terminalia catappa/欖仁樹'],
  ['Acacia confusa', 'Acacia confusa/台灣相思'],
  ['Senna siamea (syn. Cassia siamea)', 'Senna siamea (syn. Cassia siamea)/鐵刀木'],
];
for (const [pdf, excel] of speciesMatchCases) {
  assertEqual(`scientific match ${pdf}`, speciesScientificNamesMatch(pdf, excel), true, failures);
}
assertEqual('different scientific names', speciesScientificNamesMatch('Delonix regia', 'Ficus microcarpa'), false, failures);
assertEqual(
  'different scientific with vernacular',
  speciesScientificNamesMatch('Delonix regia/鳳凰木', 'Ficus microcarpa/榕樹'),
  false,
  failures
);
assertEqual(
  'whitespace variant',
  speciesScientificNamesMatch('Michelia   x  alba', 'Michelia x alba'),
  true,
  failures
);
assertEqual(
  'punctuation and case variant',
  speciesScientificNamesMatch('Senna siamea (syn. Cassia siamea)', 'senna siamea (syn.cassia siamea)'),
  true,
  failures
);
assertEqual(
  'hybrid multiply vs x',
  speciesScientificNamesMatch('Michelia × alba', 'Michelia x alba'),
  true,
  failures
);
assertEqual(
  'fullwidth slash',
  speciesScientificNamesMatch('Delonix regia', 'Delonix regia／鳳凰木'),
  true,
  failures
);
assertEqual(
  'spaces around slash',
  speciesScientificNamesMatch('Delonix regia', 'Delonix regia / 鳳凰木'),
  true,
  failures
);
assertEqual(
  'compare key strips vernacular only',
  scientificNameForCompare('Delonix regia/鳳凰木'),
  scientificNameForCompare('Delonix regia'),
  failures
);

assertEqual('header Tree Species', isExcelSpeciesHeader('Tree Species'), true, failures);
assertEqual('header Species', isExcelSpeciesHeader('Species'), true, failures);
assertEqual('header 樹種', isExcelSpeciesHeader('樹種'), true, failures);
assertEqual('header Tree No is not species', isExcelSpeciesHeader('Tree No'), false, failures);

const speciesFlatCases = [
  {
    name: 'species label then value',
    text: '230 Tree Species 樹種 Michelia x alba Large Tree (DBH ≥ 500mm',
  },
  {
    name: 'species value then label',
    text: 'Michelia x alba Tree Species 樹種 FTA-T0012 Orange',
  },
  {
    name: 'species chinese label then value',
    text: '樹種 Michelia x alba Triage Colour Orange',
  },
];
for (const c of speciesFlatCases) {
  assertEqual(`${c.name}`, extractTreeSpeciesFromFlatText(c.text), 'Michelia x alba', failures);
}
assertEqual(
  'species footnote ignored',
  extractTreeSpeciesFromFlatText('* 20 Common Tree Species requiring special attention should be duly considered'),
  '',
  failures
);
assertEqual(
  'species does not grab tree id',
  extractTreeSpeciesFromFlatText('Tree Species 樹種 FTA-T0012 Crown Spread'),
  '',
  failures
);

const splitSpeciesItems = [
  { str: 'Dept. Tree ID', x: 142, y: 652.76 },
  { str: 'FTA-T0012', x: 202, y: 650.13 },
  { str: 'Tree', x: 267, y: 652.76 },
  { str: 'Species', x: 279.5, y: 652.76 },
  { str: '樹種', x: 267, y: 647.49 },
  { str: 'Michelia', x: 312, y: 650.13 },
  { str: 'x', x: 334.5, y: 650.13 },
  { str: 'alba', x: 339.5, y: 650.13 },
  { str: 'Triage Colour', x: 472, y: 652.76 },
  { str: '分流顏色', x: 472, y: 647.49 },
  { str: 'Orange', x: 542, y: 650.13 },
  { str: 'Wong Kwok Leung', x: 400, y: 737 },
];
assertEqual(
  'species split tokens',
  extractTreeSpeciesFromItems(splitSpeciesItems),
  'Michelia x alba',
  failures
);

// Interval-panel record mapping must keep date/time and the three metrics
const intervalRecord = {
  tree_id: result.treeId || 'Unknown',
  date: result.date || 'Unknown',
  time: result.time || 'Unknown',
  last_insp_date: result.last_insp_date || 'Unknown',
  height: result.height || 0,
  spread: result.spread || 0,
  dbh: result.dbh || 0,
  triage: result.triage || '',
};
assertEqual('interval tree_id', intervalRecord.tree_id, 'FTA-T0012', failures);
assertEqual('interval date', intervalRecord.date, '27/12/2025', failures);
assertEqual('interval time', intervalRecord.time, '09:30', failures);
assertEqual('interval last', intervalRecord.last_insp_date, '22/10/2024', failures);
assertEqual('interval height', Number(intervalRecord.height), 18, failures);
assertEqual('interval spread', Number(intervalRecord.spread), 6, failures);
assertEqual('interval dbh', Number(intervalRecord.dbh), 230, failures);
assertEqual('interval triage', intervalRecord.triage, 'Orange', failures);

assertEqual('daily limit constant', DAILY_FORM2_LIMIT, 15, failures);

function makeForms(n, officer, date, start = 0) {
  return Array.from({ length: n }, (_, i) => ({
    officer,
    date,
    treeId: `FTA-T${String(start + i + 1).padStart(4, '0')}`,
    filename: `f${start + i}.pdf`,
  }));
}

const s15 = summarizeDailyOfficerCounts(makeForms(15, 'Wong Kwok Leung', '27/12/2025'));
assertEqual('15 same officer+date groups', s15.groups.length, 1, failures);
assertEqual('15 count', s15.groups[0].count, 15, failures);
assertEqual('15 not over', s15.groups[0].overLimit, false, failures);
assertEqual('15 over groups', s15.overLimitGroups.length, 0, failures);
assertEqual('15 missing', s15.missing.length, 0, failures);

const s16 = summarizeDailyOfficerCounts(makeForms(16, 'Wong Kwok Leung', '27/12/2025'));
assertEqual('16 count', s16.groups[0].count, 16, failures);
assertEqual('16 over', s16.groups[0].overLimit, true, failures);
assertEqual('16 over groups', s16.overLimitGroups.length, 1, failures);
assertEqual('16 isOverLimitRecord', isOverLimitRecord(s16, 'Wong Kwok Leung', '27/12/2025'), true, failures);

const mixedDates = [
  ...makeForms(10, 'Wong Kwok Leung', '27/12/2025'),
  ...makeForms(10, 'Wong Kwok Leung', '28/12/2025', 10),
];
const sDates = summarizeDailyOfficerCounts(mixedDates);
assertEqual('different dates groups', sDates.groups.length, 2, failures);
assertEqual('different dates not over', sDates.groups.every((g) => !g.overLimit), true, failures);
assertEqual('different dates counts', sDates.groups.every((g) => g.count === 10), true, failures);

const mixedOfficers = [
  ...makeForms(10, 'Wong Kwok Leung', '27/12/2025'),
  ...makeForms(10, 'Chan Tai Man', '27/12/2025', 10),
];
const sOfficers = summarizeDailyOfficerCounts(mixedOfficers);
assertEqual('different officers groups', sOfficers.groups.length, 2, failures);
assertEqual('different officers not over', sOfficers.groups.every((g) => !g.overLimit), true, failures);

const whitespaceNames = [
  { officer: 'Wong Kwok Leung', date: '27/12/2025', treeId: 'A', filename: 'a.pdf' },
  { officer: '  Wong   Kwok  Leung ', date: '27/12/2025', treeId: 'B', filename: 'b.pdf' },
];
const sWs = summarizeDailyOfficerCounts(whitespaceNames);
assertEqual('whitespace same person groups', sWs.groups.length, 1, failures);
assertEqual('whitespace count', sWs.groups[0].count, 2, failures);
assertEqual('whitespace display first spelling', sWs.groups[0].officer, 'Wong Kwok Leung', failures);

const withMissing = [
  { officer: 'Wong Kwok Leung', date: '27/12/2025', treeId: 'OK', filename: 'ok.pdf' },
  { officer: '', date: '27/12/2025', treeId: 'M1', filename: 'm1.pdf' },
  { officer: 'Wong Kwok Leung', date: '', treeId: 'M2', filename: 'm2.pdf' },
  { officer: 'Unknown', date: '27/12/2025', treeId: 'M3', filename: 'm3.pdf' },
  { officer: 'Someone', date: 'Unknown', treeId: 'M4', filename: 'm4.pdf' },
];
const sMiss = summarizeDailyOfficerCounts(withMissing);
assertEqual('missing excluded group count', sMiss.groups.length, 1, failures);
assertEqual('missing excluded quota count', sMiss.groups[0].count, 1, failures);
assertEqual('missing excluded not over', sMiss.groups[0].overLimit, false, failures);
assertEqual('missing list length', sMiss.missing.length, 4, failures);
assertEqual('missing not over-limit flagged', isOverLimitRecord(sMiss, '', '27/12/2025'), false, failures);
assertEqual('unknown officer not a quota key', isOverLimitRecord(sMiss, 'Unknown', '27/12/2025'), false, failures);

function assertIncludes(label, haystack, needle, failures) {
  if (!haystack.includes(needle)) {
    failures.push(`${label}: missing ${JSON.stringify(needle)}`);
  }
}

const indexHtml = readFileSync(join(__dirname, 'index.html'), 'utf8');
assertIncludes(
  'interval table headers',
  indexHtml,
  '<th>樹高 (m)</th><th>樹冠闊度 (m)</th><th>Aggregated DBH (mm)</th><th>分流顏色</th>',
  failures
);
assertIncludes(
  'interval Excel headers',
  indexHtml,
  "'Tree Height (m)', 'Crown Spread (m)', 'Aggregated DBH (mm)', 'Triage Colour'",
  failures
);
assertIncludes('interval table cells', indexHtml, 'ivFmtMetric(r.height)', failures);
assertIncludes('interval Excel cells', indexHtml, 'ivExportMetric(r.height)', failures);
assertIncludes('interval triage cell', indexHtml, 'ivFmt(r.triage)', failures);
assertIncludes('interval Excel triage', indexHtml, 'r.triage ||', failures);
assertIncludes('full-compare batch section', indexHtml, 'id="flBatchSection"', failures);
assertIncludes('full-compare dual old input', indexHtml, 'id="flOldInput"', failures);
assertIncludes('full-compare dual new input', indexHtml, 'id="flNewInput"', failures);
assertIncludes('excel-compare triage header', indexHtml, '<th>分流顏色<br>PDF / Excel</th>', failures);
assertIncludes('excel-compare species header', indexHtml, '<th>樹種<br>PDF / Excel</th>', failures);
assertIncludes('excel-compare species display', indexHtml, 'excelSpeciesDisp', failures);
assertIncludes('excel-compare species flag', indexHtml, 'exExcelHasSpecies', failures);
assertIncludes('excel-compare uses scientific matcher', indexHtml, 'speciesScientificNamesMatch(p.species, excel.species)', failures);
assertIncludes('excel-compare displays raw excel species', indexHtml, "String(excel.species || '').trim()", failures);
assertIncludes('full-compare uses form2FieldValuesDiffer', indexHtml, 'form2FieldValuesDiffer(key, va, vb)', failures);
assertIncludes('full-compare begin button', indexHtml, '開始對比', failures);
assertIncludes('index imports daily quota helper', indexHtml, 'summarizeDailyOfficerCounts', failures);
assertIncludes('index excel keeps officer', indexHtml, "officer: m.officer || ''", failures);
assertIncludes('index excel keeps date', indexHtml, "date: m.date || ''", failures);
assertIncludes('index interval subtitle 15/day', indexHtml, '同一人每日最多 15 份 Form 2', failures);
assertIncludes('index interval excel quota sheet', indexHtml, "'每日份數'", failures);
assertIncludes('index excel compare shows quota', indexHtml, 'renderDailyQuotaSummaryHtml(quota, escapeHtml)', failures);
assertIncludes('index full compare shows quota', indexHtml, 'renderDailyQuotaSummaryHtml(quota, escapeHtml)', failures);
assertIncludes('index interval shows quota first', indexHtml, 'let html = renderDailyQuotaSummaryHtml(quota, escapeHtml);', failures);
assertIncludes('assessment tab label', indexHtml, '目標物／風險摘要＋已勾選／相片說明', failures);
assertIncludes('assessment panel id', indexHtml, 'id="panel-assessment"', failures);
assertIncludes('assessment word export import', indexHtml, 'buildTargetAssessmentDocx', failures);
assertIncludes('assessment word filename', indexHtml, 'TARGET_ASSESSMENT_DOCX_FILENAME', failures);
assertIncludes('assessment card title uses file ref and date', indexHtml, 'taCardTitle', failures);
assertIncludes('assessment duplicate tree id banner', indexHtml, '同一 Tree ID 出現喺多份 PDF，已按檔案分開顯示，沒有合併或覆蓋。', failures);
assertIncludes('assessment ident triage', indexHtml, "taIdent('Triage Colour 分流顏色', r.triage)", failures);
assertIncludes('assessment ident height', indexHtml, "taIdent('Tree Height (m) 樹高', r.height)", failures);
assertIncludes('assessment ident spread', indexHtml, "taIdent('Crown Spread (m) 樹冠闊度', r.spread)", failures);
assertIncludes('assessment ident dbh', indexHtml, "taIdent('Aggregated DBH (mm)', r.dbh)", failures);
assertIncludes('assessment notes always visible', indexHtml, '沒有摘錄到備註', failures);
assertIncludes('assessment excel export button', indexHtml, 'id="taExportXlsxBtn"', failures);
assertIncludes('assessment excel export label', indexHtml, '匯出 Excel', failures);
assertIncludes('assessment word export still present', indexHtml, '匯出 Word', failures);
assertIncludes('assessment excel filename', indexHtml, 'TARGET_ASSESSMENT_XLSX_FILENAME', failures);
assertIncludes('assessment excel helper import', indexHtml, 'buildTargetAssessmentWorkbookData', failures);
assertIncludes('assessment excel uses SheetJS aoa', indexHtml, 'XLSX.utils.aoa_to_sheet(sheet.aoa)', failures);
assertIncludes('assessment subtitle mentions Word and Excel', indexHtml, '匯出 Word（.docx）或 Excel（.xlsx）', failures);
assertIncludes('assessment summary mentions Word and Excel', indexHtml, '可匯出為一個 Word 檔或一個 Excel 檔', failures);
assertIncludes('index imports sortForm2Records', indexHtml, 'sortForm2Records', failures);
assertIncludes('assessment sorts before render', indexHtml, 'taResults = sortForm2Records(taResults)', failures);
assertIncludes('excel compare sorts results', indexHtml, 'exPdfResults = sortForm2Records(exPdfResults)', failures);
assertIncludes('full compare sorts old results', indexHtml, 'flOldResults = sortForm2Records(flOldResults)', failures);
assertIncludes('full compare sorts new results', indexHtml, 'flNewResults = sortForm2Records(flNewResults)', failures);
assertIncludes('full compare select uses sorted array index', indexHtml, 'return `<option value="${i}">${escapeHtml(label)}</option>`', failures);
assertIncludes('interval display uses Tree ID sort', indexHtml, 'const display = sortForm2Records(ivRecords)', failures);
assertIncludes('interval excel uses Tree ID sort', indexHtml, 'const rows = sortForm2Records(ivRecords).map', failures);

const quotaHtml = renderDailyQuotaSummaryHtml(s16);
assertIncludes('quota html officer col', quotaHtml, '<th>巡查人員</th>', failures);
assertIncludes('quota html date col', quotaHtml, '<th>巡檢日期</th>', failures);
assertIncludes('quota html count col', quotaHtml, '<th>份數</th>', failures);
assertIncludes('quota html over col', quotaHtml, '<th>是否超限</th>', failures);
assertIncludes('quota html over badge', quotaHtml, '超限', failures);
assertIncludes('quota html uses inspection date not completion', quotaHtml, '不以「完成表格2日期」計算', failures);

const exportRows = dailyQuotaExportRows(s16);
assertEqual('export header officer', exportRows[0][0], '巡查人員', failures);
assertEqual('export over flag', exportRows[1][3], '超限', failures);

const fullHtml = readFileSync(join(__dirname, 'Form2_Full_Compare.html'), 'utf8');
assertIncludes(
  'standalone full-compare overview headers',
  fullHtml,
  '<th>樹高 (m)</th><th>樹冠闊度 (m)</th><th>Aggregated DBH (mm)</th><th>分流顏色</th>',
  failures
);
assertIncludes('standalone full-compare sorts results', fullHtml, 'results = sortForm2Records(results)', failures);
assertIncludes('standalone full-compare select uses array index', fullHtml, 'return `<option value="${i}">${label}</option>`', failures);

const excelHtml = readFileSync(join(__dirname, 'Form2_vs_Excel_Compare.html'), 'utf8');
assertIncludes('standalone excel-compare sorts results', excelHtml, 'pdfResults = sortForm2Records(pdfResults)', failures);

const docxSrc = readFileSync(join(__dirname, 'form2_docx.mjs'), 'utf8');
assertIncludes('docx builder sorts records', docxSrc, 'documentXml(sortForm2Records(records))', failures);

const xlsxSrc = readFileSync(join(__dirname, 'form2_xlsx.mjs'), 'utf8');
assertIncludes('xlsx builder sorts records', xlsxSrc, 'sortForm2Records', failures);
assertIncludes('xlsx builder filename', xlsxSrc, "Form2_Target_Assessment_Summary.xlsx", failures);

const checkedXlsxSrc = readFileSync(join(__dirname, 'form2_checked_xlsx.mjs'), 'utf8');
assertIncludes('checked xlsx builder sorts records', checkedXlsxSrc, 'sortForm2Records', failures);
assertIncludes('checked xlsx filename', checkedXlsxSrc, 'Form2_Checked_Items_and_Photo_Captions.xlsx', failures);
assertEqual('checked xlsx filename constant', CHECKED_ITEMS_XLSX_FILENAME, 'Form2_Checked_Items_and_Photo_Captions.xlsx', failures);

assertEqual('separate checked tab removed', indexHtml.includes('data-panel="panel-checked"'), false, failures);
assertEqual('separate checked panel removed', indexHtml.includes('id="panel-checked"'), false, failures);
assertIncludes('combined tab shows checked items section', indexHtml, '<h4>已勾選項目</h4>', failures);
assertIncludes('combined tab shows photo captions section', indexHtml, '<h4>相片說明</h4>', failures);
assertIncludes('combined checked export button', indexHtml, 'id="taExportCheckedXlsxBtn"', failures);
assertIncludes('combined checked export label', indexHtml, '匯出已勾選／相片 Excel', failures);
assertIncludes('combined assessment excel label', indexHtml, '匯出目標物 Excel', failures);
assertIncludes('checked export uses helper', indexHtml, 'buildCheckedItemsWorkbookData', failures);
assertIncludes('combined tab applies caption filter', indexHtml, 'filterDisplayPhotoCaptions(r.photoCaptions', failures);

function labelsOf(rec) {
  return (rec?.checkedItems || []).map((c) => c.label);
}
function sectionsOf(rec) {
  return (rec?.checkedItems || []).map((c) => c.section);
}
function captionsOf(rec) {
  return (rec?.photoCaptions || []).map((c) => c.caption);
}

if (result) {
  assertEqual('FTA raw checked count', result.checkedItems?.length, 27, failures);
  assertEqual('FTA has Large Tree', labelsOf(result).some((l) => l.includes('Large Tree')), true, failures);
  assertEqual('FTA has Housing estate', labelsOf(result).some((l) => l.includes('Housing estate')), true, failures);
  assertEqual('FTA has Wounds or mechanical injury', labelsOf(result).some((l) => l.includes('Wounds or mechanical injury')), true, failures);
  assertEqual('FTA has Flat not Man-made', labelsOf(result).some((l) => /^Flat\b/.test(l)), true, failures);
  assertEqual('FTA does not list Man-made slope as checked', labelsOf(result).some((l) => /Man-made slope/i.test(l)), false, failures);
  assertEqual('FTA does not list Cleaned as checked', labelsOf(result).some((l) => /Cleaned/i.test(l)), false, failures);
  assertEqual('FTA Tree Status section present', sectionsOf(result).includes('Tree Status 樹木類別'), true, failures);
  assertEqual('FTA Site changes None', result.checkedItems.some((c) => c.section === 'Site changes 場地改變' && c.label.includes('None')), true, failures);
  assertEqual('FTA Inspection limitations None', result.checkedItems.some((c) => c.section === 'Inspection limitations 檢查限制' && c.label.includes('None')), true, failures);
  assertEqual('FTA photo captions empty (no text on attached pages)', captionsOf(result).length, 0, failures);
}

if (otResult) {
  assertEqual('OT-T0015 raw checked count', otResult.checkedItems?.length, 26, failures);
  assertEqual('OT-T0015 Exposed root checked', labelsOf(otResult).some((l) => /Exposed root/i.test(l)), true, failures);
  assertEqual('OT-T0015 captions include Restricted root', captionsOf(otResult).includes('Restricted root'), true, failures);
  assertEqual('OT-T0015 captions include Wholeview', captionsOf(otResult).includes('Wholeview'), true, failures);
  assertEqual('OT-T0015 captions include Tree location plan', captionsOf(otResult).includes('Tree location plan'), true, failures);
  assertEqual('OT-T0015 caption count', otResult.photoCaptions?.length, 7, failures);
  assertEqual('OT-T0015 captions ordered by page', otResult.photoCaptions.map((c) => c.page).join(','), '5,6,7,8,9,10,11', failures);
}

if (ot0007Result) {
  assertEqual('OT-T0007 raw checked count', ot0007Result.checkedItems?.length, 26, failures);
  assertEqual('OT-T0007 Other tree', labelsOf(ot0007Result).some((l) => /Other tree/i.test(l)), true, failures);
  assertEqual('OT-T0007 not Large Tree', labelsOf(ot0007Result).some((l) => /Large Tree/i.test(l)), false, failures);
  assertEqual('OT-T0007 Co-dominant branches', labelsOf(ot0007Result).some((l) => /Co-dominant branches/i.test(l)), true, failures);
  assertEqual('OT-T0007 captions include Root restriction', captionsOf(ot0007Result).includes('Root restriction'), true, failures);
  assertEqual('OT-T0007 captions include Leaning trunk', captionsOf(ot0007Result).includes('Leaning trunk - 14 degrees'), true, failures);
  assertEqual('OT-T0007 captions include Wholeview', captionsOf(ot0007Result).includes('Wholeview'), true, failures);
  assertEqual('OT-T0007 caption count', ot0007Result.photoCaptions?.length, 8, failures);
}

if (ot0009Result) {
  assertEqual('OT-T0009 raw checked count', ot0009Result.checkedItems?.length, 27, failures);
  assertEqual('OT-T0009 Raised pruning', labelsOf(ot0009Result).some((l) => /^Raised\b/.test(l)), true, failures);
  assertEqual('OT-T0009 Raised label does not swallow Others', labelsOf(ot0009Result).some((l) => /Raised/.test(l) && /Others/.test(l)), false, failures);
  assertEqual('OT-T0009 Wounds checked', labelsOf(ot0009Result).some((l) => /Wounds or mechanical injury/i.test(l)), true, failures);
  assertEqual('OT-T0009 captions include Pruning wound on branch', captionsOf(ot0009Result).includes('Pruning wound on branch'), true, failures);
  assertEqual('OT-T0009 captions include Wholeview', captionsOf(ot0009Result).includes('Wholeview'), true, failures);
  assertEqual('OT-T0009 caption count', ot0009Result.photoCaptions?.length, 8, failures);
}

const ckInput = [otResult, result, ot0009Result, ot0007Result].filter(Boolean).map((r) => ({
  ...r,
  filename: `${r.treeId}.pdf`,
}));
const ckWb = buildCheckedItemsWorkbookData(ckInput);
assertEqual('checked wb sheet count', ckWb.sheets.length, 3, failures);
assertEqual('checked wb sheet1', ckWb.sheets[0].name, CHECKED_ITEMS_SHEET_NAMES.summary, failures);
assertEqual('checked wb sheet2', ckWb.sheets[1].name, '已勾選項目', failures);
assertEqual('checked wb sheet3', ckWb.sheets[2].name, '相片說明', failures);
const ckSummary = ckWb.sheets[0].aoa;
const ckIds = ckSummary.slice(1).map((r) => r[0]);
if (result && otResult && ot0007Result && ot0009Result) {
  assertEqual('checked wb sort FTA,0007,0009,0015', ckIds.join(','), 'FTA-T0012,OT-T0007,OT-T0009,OT-T0015', failures);
}
if (ot0007Result) {
  const dupCk = buildCheckedItemsWorkbookData([
    { ...ot0007Result, filename: 'a.pdf' },
    { ...ot0007Result, filename: 'b.pdf' },
  ]);
  assertEqual('checked wb same Tree ID not merged', dupCk.sheets[0].aoa.length - 1, 2, failures);
  assertEqual('checked wb child rows not merged', dupCk.sheets[1].aoa.length - 1, filterDisplayCheckedItems(ot0007Result.checkedItems).length * 2, failures);
}



// Dedicated 樹木號碼 + 相片說明 workbook
{
  const tcWb = buildTreeIdPhotoCaptionsWorkbookData(ckInput);
  assertEqual('tree-caption filename', tcWb.filename, 'Form2_TreeID_Photo_Captions.xlsx', failures);
  assertEqual('tree-caption filename const', TREE_ID_CAPTIONS_XLSX_FILENAME, 'Form2_TreeID_Photo_Captions.xlsx', failures);
  assertEqual('tree-caption one sheet', tcWb.sheets.length, 1, failures);
  assertEqual('tree-caption sheet name', tcWb.sheets[0].name, TREE_ID_CAPTIONS_SHEET_NAME, failures);
  const tc = tcWb.sheets[0].aoa;
  assertEqual('tree-caption headers', tc[0].join('|'), '樹木號碼 (Dept. Tree ID)|相片說明', failures);
  assertEqual('tree-caption two columns only', tc.every((r) => r.length === 2), true, failures);
  const rows = tc.slice(1);
  const rowIds = rows.map((r) => r[0]);
  assertEqual('tree-caption one row per Tree ID', new Set(rowIds).size, rowIds.length, failures);
  assertEqual('tree-caption rows sorted by Tree ID', rowIds.join(','), ['OT-T0007', 'OT-T0009', 'OT-T0015'].filter((id) => ckInput.some((r) => r.treeId === id)).join(','), failures);
  const expectedById = new Map();
  for (const rec of sortForm2Records(ckInput)) {
    const caps = filterDisplayPhotoCaptions(rec.photoCaptions || [])
      .map((c) => String(c.caption || '').trim())
      .filter(Boolean);
    if (!caps.length) continue;
    const arr = expectedById.get(rec.treeId) || [];
    for (const cap of caps) if (!arr.includes(cap)) arr.push(cap);
    expectedById.set(rec.treeId, arr);
  }
  const expected = [...expectedById].map(([id, caps]) => `${id}|${caps.join('\n')}`);
  assertEqual('tree-caption rows = one per Tree ID, merged displayed captions', rows.map((r) => `${r[0]}|${r[1]}`).join(' || '), expected.join(' || '), failures);
  if (result) {
    assertEqual('tree-caption FTA with no captions omitted', rows.some((r) => r[0] === 'FTA-T0012'), false, failures);
  }
  const generics = ['Tree location plan', 'Crown condition', 'Trunk condition', 'Root condition', 'Wholeview'];
  for (const g of generics) {
    const lines = rows.flatMap((r) => String(r[1]).split('\n'));
    const hasSpecific = lines.some((l) => !generics.includes(l));
    if (hasSpecific) assertEqual(`tree-caption hides generic ${g} when specific exist`, lines.includes(g), false, failures);
  }
  const dupTc = buildTreeIdPhotoCaptionsWorkbookData([
    { treeId: 'OT-T0001', filename: 'a.pdf', file_ref: 'A', photoCaptions: [{ caption: 'Exposed root' }, { caption: 'Dieback' }] },
    { treeId: 'OT-T0001', filename: 'b.pdf', file_ref: 'B', photoCaptions: [{ caption: 'Exposed  root ' }, { caption: 'Cavity' }] },
  ]);
  const dupRows = dupTc.sheets[0].aoa.slice(1);
  assertEqual('tree-caption same Tree ID in two PDFs merged into one row', dupRows.length, 1, failures);
  assertEqual('tree-caption merged captions newline-joined, identical deduped', dupRows[0]?.[1], 'Exposed root\nDieback\nCavity', failures);
  assertEqual('tree-caption merged row has no filename/file ref', dupRows[0]?.length, 2, failures);
  const noneTc = buildTreeIdPhotoCaptionsWorkbookData([{ treeId: 'X-T1', filename: 'x.pdf', photoCaptions: [] }]);
  assertEqual('tree-caption no captions → header only', noneTc.sheets[0].aoa.length, 1, failures);
  const genericOnly = buildTreeIdPhotoCaptionsWorkbookData([{ treeId: 'X-T2', filename: 'x2.pdf', photoCaptions: [{ caption: 'Wholeview' }] }]);
  assertEqual('tree-caption generic-only keeps generic', genericOnly.sheets[0].aoa.slice(1).map((r) => r[1]).join(','), 'Wholeview', failures);
  assertIncludes('index has 匯出相片說明 Excel button', indexHtml, 'id="taExportTreeCaptionsXlsxBtn"', failures);
  assertIncludes('index calls tree-caption builder', indexHtml, 'buildTreeIdPhotoCaptionsWorkbookData(taResults)', failures);
}

function displayedChecked(rec) {
  return filterDisplayCheckedItems(rec?.checkedItems || []);
}
function displayedCheckedPairs(rec) {
  return displayedChecked(rec).map((c) => `${c.section} :: ${c.label}`);
}
function rawHas(rec, sectionRe, labelRe) {
  return (rec?.checkedItems || []).some((c) => sectionRe.test(c.section || '') && labelRe.test(c.label || ''));
}
function dispHas(rec, sectionRe, labelRe) {
  return displayedChecked(rec).some((c) => sectionRe.test(c.section || '') && labelRe.test(c.label || ''));
}

if (result) {
  assertEqual('FTA raw vigor Normal', rawHas(result, /Tree vigor/i, /^Normal\b/i), true, failures);
  assertEqual('FTA raw lean None', rawHas(result, /^Lean\s*傾斜/i, /^None\b/i), true, failures);
  assertEqual('FTA display hides vigor Normal', dispHas(result, /Tree vigor/i, /^Normal\b/i), false, failures);
  assertEqual('FTA display hides lean None', dispHas(result, /^Lean\s*傾斜/i, /^None\b/i), false, failures);
  assertEqual('FTA display hides Site changes', displayedChecked(result).some((c) => /Site changes|場地改變/i.test(c.section || '')), false, failures);
  assertEqual('FTA display hides Soil conditions', displayedChecked(result).some((c) => /Soil conditions|土壤情況/i.test(c.section || '')), false, failures);
  assertEqual('FTA raw Site changes still extracted', rawHas(result, /Site changes/i, /None/i), true, failures);
  assertEqual('FTA raw Soil Normal still extracted', rawHas(result, /Soil conditions/i, /^Normal\b/i), true, failures);
  assertEqual('FTA display wind Partial', dispHas(result, /Wind exposure/i, /^Partial\b/i), true, failures);
  assertEqual('FTA display hides crown density Normal', dispHas(result, /Crown density/i, /^Normal\b/i), false, failures);
  assertEqual('FTA display hides crown load Normal', dispHas(result, /Crown load/i, /^Normal\b/i), false, failures);
  assertEqual('FTA display hides foliage Normal', dispHas(result, /^Foliage\b/i, /^Normal\b/i), false, failures);
  assertEqual('FTA display hides leaf size Normal', dispHas(result, /Leaf size/i, /^Normal\b/i), false, failures);
  assertEqual('FTA display count', displayedChecked(result).length, 12, failures);
}

if (otResult) {
  assertEqual('OT-T0015 raw vigor Normal', rawHas(otResult, /Tree vigor/i, /^Normal\b/i), true, failures);
  assertEqual('OT-T0015 raw lean None', rawHas(otResult, /^Lean\s*傾斜/i, /^None\b/i), true, failures);
  assertEqual('OT-T0015 display hides vigor Normal', dispHas(otResult, /Tree vigor/i, /^Normal\b/i), false, failures);
  assertEqual('OT-T0015 display hides lean None', dispHas(otResult, /^Lean\s*傾斜/i, /^None\b/i), false, failures);
  assertEqual('OT-T0015 display count', displayedChecked(otResult).length, 11, failures);
}

if (ot0007Result) {
  assertEqual('OT-T0007 raw vigor Low', rawHas(ot0007Result, /Tree vigor/i, /^Low\b/i), true, failures);
  assertEqual('OT-T0007 display vigor Low', dispHas(ot0007Result, /Tree vigor/i, /^Low\b/i), true, failures);
  assertEqual('OT-T0007 display lean Yes', dispHas(ot0007Result, /^Lean\s*傾斜/i, /^Yes\b/i), true, failures);
  assertEqual('OT-T0007 display lean includes 14', displayedChecked(ot0007Result).some((c) => /^Lean\s*傾斜/i.test(c.section || '') && /\b14\b/.test(c.label || '')), true, failures);
  assertEqual('OT-T0007 display crown density Sparse', dispHas(ot0007Result, /Crown density/i, /Sparse/i), true, failures);
  assertEqual('OT-T0007 display hides crown load Normal', dispHas(ot0007Result, /Crown load/i, /^Normal\b/i), false, failures);
  assertEqual('OT-T0007 display count', displayedChecked(ot0007Result).length, 14, failures);
}

if (ot0009Result) {
  assertEqual('OT-T0009 raw vigor Normal', rawHas(ot0009Result, /Tree vigor/i, /^Normal\b/i), true, failures);
  assertEqual('OT-T0009 raw lean None', rawHas(ot0009Result, /^Lean\s*傾斜/i, /^None\b/i), true, failures);
  assertEqual('OT-T0009 display hides vigor Normal', dispHas(ot0009Result, /Tree vigor/i, /^Normal\b/i), false, failures);
  assertEqual('OT-T0009 display hides lean None', dispHas(ot0009Result, /^Lean\s*傾斜/i, /^None\b/i), false, failures);
  assertEqual('OT-T0009 display count', displayedChecked(ot0009Result).length, 12, failures);
}


const T25_HIDDEN_SECTIONS = [
  ['Site changes', /Site changes|場地改變/i],
  ['Soil conditions', /Soil conditions|土壤情況/i],
  ['Soil crack or crack behind lean', /Soil crack|土壤裂縫/i],
  ['Tree failure record', /Tree failure record|樹木倒塌記錄/i],
  ['Brown Root Rot disease record', /Brown Root Rot|褐根病/i],
  ['Wildlife or nesting site', /Wildlife or nesting|野生動物或鳥巢/i],
  ['Cable or brace', /Cable or brace|鋼索或支架/i],
  ['Advanced assessment', /Advanced assessment|進一步檢查/i],
  ['Inspection limitations', /Inspection limitations|檢查限制/i],
];
for (const [name, rec] of [['FTA-T0012', result], ['OT-T0015', otResult], ['OT-T0007', ot0007Result], ['OT-T0009', ot0009Result]]) {
  if (!rec) continue;
  const disp = displayedChecked(rec);
  for (const [label, re] of T25_HIDDEN_SECTIONS) {
    assertEqual(`${name} display hides ${label}`, disp.some((c) => re.test(c.section || '')), false, failures);
  }
}
if (result) {
  for (const [label, re] of T25_HIDDEN_SECTIONS.filter(([l]) => /Soil crack|Tree failure|Brown Root|Wildlife|Cable|Advanced|Inspection lim/.test(l))) {
    assertEqual(`FTA raw still has ${label}`, (result.checkedItems || []).some((c) => re.test(c.section || '')), true, failures);
  }
}

const synthetic = filterDisplayCheckedItems([
  { section: 'Tree vigor 茁壯程度', label: 'High 高' },
  { section: 'Tree vigor 茁壯程度', label: 'Normal 正常' },
  { section: 'Lean 傾斜', label: 'Yes 有' },
  { section: 'Lean 傾斜', label: 'None 沒' },
  { section: 'Wind exposure 受風情況', label: 'Exposed 暴露' },
  { section: 'Wind exposure 受風情況', label: 'Normal 正常' },
  { section: 'Site changes 場地改變', label: 'None 沒有' },
  { section: 'Soil conditions 土壤情況', label: 'Normal 正常' },
  { section: 'Pruning History 修剪歷史', label: 'Raised 提升樹冠' },
]);
assertEqual(
  'synthetic display keeps non-default vigor/lean/wind',
  synthetic.map((c) => `${c.section}|${c.label}`).join(' || '),
  'Tree vigor 茁壯程度|High 高 || Lean 傾斜|Yes 有 || Wind exposure 受風情況|Exposed 暴露 || Pruning History 修剪歷史|Raised 提升樹冠',
  failures
);

function displayedCaptions(rec) {
  return filterDisplayPhotoCaptions(rec?.photoCaptions || []).map((c) => c.caption);
}

const onlyGenerics = filterDisplayPhotoCaptions([
  { caption: 'Tree location plan', page: 5, index: 1 },
  { caption: 'Crown condition', page: 6, index: 2 },
  { caption: 'Trunk condition', page: 7, index: 3 },
  { caption: 'Root condition', page: 8, index: 4 },
  { caption: 'Whole view', page: 9, index: 5 },
  { caption: 'Wholeview', page: 10, index: 6 },
]);
assertEqual('only generics kept', onlyGenerics.map((c) => c.caption).join('|'), 'Tree location plan|Crown condition|Trunk condition|Root condition|Whole view|Wholeview', failures);

const mixedCase = filterDisplayPhotoCaptions([
  { caption: '  TREE   LOCATION   PLAN. ', page: 1 },
  { caption: 'Restricted root', page: 2 },
  { caption: 'whole-view', page: 3 },
]);
assertEqual('case/spacing/punct generics dropped when specific exists', mixedCase.map((c) => c.caption).join('|'), 'Restricted root', failures);

assertEqual('empty captions stay empty', filterDisplayPhotoCaptions([]).length, 0, failures);

if (result) {
  assertEqual('FTA raw photo captions empty', captionsOf(result).length, 0, failures);
  assertEqual('FTA displayed photo captions empty', displayedCaptions(result).length, 0, failures);
}

if (otResult) {
  assertEqual('OT-T0015 raw captions still include Wholeview', captionsOf(otResult).includes('Wholeview'), true, failures);
  assertEqual('OT-T0015 displayed captions', displayedCaptions(otResult).join('|'), 'Exposed root|Restricted root', failures);
}

if (ot0007Result) {
  assertEqual('OT-T0007 displayed captions', displayedCaptions(ot0007Result).join('|'), 'Co-dominant branches|Root restriction|Leaning trunk - 14 degrees', failures);
}

if (ot0009Result) {
  assertEqual('OT-T0009 raw captions include Wholeview', captionsOf(ot0009Result).includes('Wholeview'), true, failures);
  assertEqual('OT-T0009 displayed captions', displayedCaptions(ot0009Result).join('|'), 'Pruning wound on branch|Co-dominant branches|Root restriction', failures);
}

function workbookCaptionTexts(wb, treeId) {
  const aoa = wb.sheets.find((sh) => sh.name === '相片說明')?.aoa || [];
  return aoa.slice(1).filter((r) => r[0] === treeId).map((r) => r[5]);
}
if (otResult && ot0007Result && ot0009Result && result) {
  const exportWb = buildCheckedItemsWorkbookData([
    { ...result, filename: 'FTA-T0012.pdf' },
    { ...otResult, filename: 'OT-T0015.pdf' },
    { ...ot0007Result, filename: 'OT-T0007.pdf' },
    { ...ot0009Result, filename: 'OT-T0009.pdf' },
  ]);
  assertEqual('xlsx OT-T0015 displayed captions', workbookCaptionTexts(exportWb, 'OT-T0015').join('|'), 'Exposed root|Restricted root', failures);
  assertEqual('xlsx OT-T0007 displayed captions', workbookCaptionTexts(exportWb, 'OT-T0007').join('|'), 'Co-dominant branches|Root restriction|Leaning trunk - 14 degrees', failures);
  assertEqual('xlsx OT-T0009 displayed captions', workbookCaptionTexts(exportWb, 'OT-T0009').join('|'), 'Pruning wound on branch|Co-dominant branches|Root restriction', failures);
  assertEqual('xlsx FTA captions empty', workbookCaptionTexts(exportWb, 'FTA-T0012').length, 0, failures);

  const genericsOnlyWb = buildCheckedItemsWorkbookData([
    {
      treeId: 'OT-T0099',
      filename: 'only-generic.pdf',
      photoCaptions: [
        { caption: 'Tree location plan', page: 5, index: 1 },
        { caption: 'Wholeview', page: 6, index: 2 },
      ],
    },
  ]);
  assertEqual('xlsx only-generic captions kept', workbookCaptionTexts(genericsOnlyWb, 'OT-T0099').join('|'), 'Tree location plan|Wholeview', failures);
}

const indexHtmlForFilter = indexHtml;
assertIncludes('index uses shared caption filter', indexHtmlForFilter, 'filterDisplayPhotoCaptions(r.photoCaptions', failures);
const checkedXlsxSrc2 = readFileSync(join(__dirname, 'form2_checked_xlsx.mjs'), 'utf8');
assertIncludes('xlsx uses shared caption filter', checkedXlsxSrc2, 'filterDisplayPhotoCaptions(rec.photoCaptions', failures);

// --- Old/new Tree ID merge + review follow-up helpers ---
{
  assertEqual('normalizeTreeIdKey trims/case', normalizeTreeIdKey('  fta-t0012 '), 'FTA-T0012', failures);

  const oldList = [
    { treeId: 'FTA-T0012', filename: 'old-a.pdf', inspDate: '01/01/2025', height: '10', notes: 'old note', species: 'Michelia x alba' },
    { treeId: 'OT-T0007', filename: 'old-b.pdf', inspDate: '02/01/2025', height: '8', notes: 'leaning', species: 'Aleurites moluccana' },
  ];
  const newList = [
    { treeId: 'fta-t0012', filename: 'new-a.pdf', inspDate: '01/06/2025', height: '12', notes: 'updated note buttress root', species: 'Michelia × alba',
      targets: [{ no: '1', description: 'Footpath', zone: '1', occupancy: 'occasional', remove: 'No', restrict: 'No' }],
      photoCaptions: [{ caption: 'Buttress root' }], checkedItems: [{ section: 'Topography 地形', label: 'Raised planter 增高花槽' }] },
    { treeId: 'FTA-T0030', filename: 'new-only.pdf', inspDate: '03/06/2025', height: '9', notes: 'only new' },
  ];
  const merged = mergeOldNewByTreeId(oldList, newList);
  assertEqual('merge id order', merged.map((p) => p.treeId).join(','), 'FTA-T0012,FTA-T0030,OT-T0007', failures);
  assertEqual('merge FTA status', merged[0].status, '兩邊都有', failures);
  assertEqual('merge FTA changed', merged[0].changed, true, failures);
  assertEqual('merge FTA-T0030 only new', merged[1].status, '只有新', failures);
  assertEqual('merge OT only old', merged[2].status, '只有舊', failures);
  assertEqual('merge normalizes case for match', normalizeTreeIdKey(merged[0].old.treeId) === normalizeTreeIdKey(merged[0].new.treeId), true, failures);

  const diffs = countForm2FieldDiffs(merged[0].old, merged[0].new);
  assertEqual('countForm2FieldDiffs has height', diffs.diffs.some((d) => d.key === 'height'), true, failures);
  assertEqual('FORM2_COMPARE_FIELDS non-empty', FORM2_COMPARE_FIELDS.length > 10, true, failures);

  const phrases = tokenizeReviewPhrases('Review Target occupancy rate occasional Topography: Raised planter');
  assertEqual('tokenize has occupancy phrase', phrases.some((p) => /occupancy rate occasional/i.test(p)), true, failures);
  assertEqual('tokenize has raised planter', phrases.some((p) => /raised planter/i.test(p)), true, failures);
  assertEqual('tokenize drops bare Topography:', phrases.some((p) => /^Topography:\s*$/i.test(p)), false, failures);

  const blob = buildForm2SearchBlob(merged[0].new);
  assertEqual('search blob has occupancy', blob.includes('occasional'), true, failures);
  assertEqual('search blob has raised planter', blob.includes('raised planter'), true, failures);
  const presence = reviewPhrasesInBlob(['Raised planter', 'missing phrase xyz'], blob);
  assertEqual('phrase presence partial', presence.status, '部分出現', failures);
  assertEqual('phrase presence foundCount', presence.foundCount, 1, failures);
  assertEqual('all phrases found status', reviewPhrasesInBlob(['Raised planter', 'occasional'], blob).status, '有出現', failures);
  assertEqual('no phrases found status', reviewPhrasesInBlob(['zzzz-not-present'], blob).status, '未見', failures);

  const parsedText = parseReviewRowsFromText('FTA-T0012\tReview Target occupancy rate occasional Topography: Raised planter\nTree ID, remarks\nFTA-T0030 | only new tree\n');
  assertEqual('parseReviewRowsFromText count', parsedText.length, 2, failures);
  assertEqual('parseReviewRowsFromText first id', parsedText[0].treeId, 'FTA-T0012', failures);
  const parsedAoa = parseReviewRowsFromAoa([
    ['樹木號碼', '說明'],
    ['FTA-T0012', 'Review buttress root'],
    ['skip', 'no'],
    ['OT-T0007', 'leaning'],
  ]);
  assertEqual('parseReviewRowsFromAoa count', parsedAoa.length, 2, failures);

  const follow = evaluateReviewFollowUp(parsedText, merged);
  assertEqual('follow-up FTA formChange', follow[0].formChange, '有改動', failures);
  assertEqual('follow-up FTA has phrase status not 無新 Form', follow[0].phraseStatus !== '無新 Form', true, failures);
  assertEqual('follow-up FTA-T0030 only new formChange', follow[1].formChange, '只有新', failures);

  const missing = evaluateReviewFollowUp([{ treeId: 'ZZ-T9999', text: 'Review nothing' }], merged);
  assertEqual('follow-up missing Form', missing[0].formChange, '缺 Form 2', failures);
  assertEqual('follow-up missing phraseStatus', missing[0].phraseStatus, '無新 Form', failures);

  // Assessment ＋ checked scope: height-only change is NOT a change; target/checked changes are.
  const baseA = {
    treeId: 'FTA-T0012', height: '10', species: 'Michelia x alba', overallTreeRisk: 'Low', overallResidualRisk: 'Low', nextInspectionDate: '27/12/2026', notes: 'fair',
    targets: [{ no: '1', description: 'People', zone: 'Within dripline', occupancy: 'Frequent', remove: 'N', restrict: 'N' }],
    risks: [{ no: '1', treePart: 'Trunk', condition: 'Wound', partSize: '230', fallDistance: '18', failure: 'Possible', impact: 'Medium', failureAndImpact: 'Unlikely', consequences: 'Severe', riskRating: 'Low' }],
    mitigations: [{ no: '1', treePart: 'Trunk', measures: 'Others : N/A', completionDate: '27/12/2025', residualRisk: 'Low' }],
    checkedItems: [
      { section: 'Site Conditions 場地狀況', label: 'Flat 平地' },
      { section: 'Trunk Conditions 主幹狀況', label: 'Poor taper 不良漸尖生長' },
      { section: 'Tree vigor 樹木活力', label: 'Normal 正常' },
    ],
  };
  const heightOnly = { ...baseA, height: '20', species: 'Other species' };
  const scopeH = compareAssessmentCheckedScope(baseA, heightOnly);
  // 樹種／樹高 now count toward 有冇改 (user request t32u)
  assertEqual('scope counts height/species change', scopeH.changed, true, failures);
  assertEqual('scope height/species changed sections', scopeH.changedSections.join(','), '樹種,樹高', failures);
  const mergedH = mergeOldNewByTreeId([baseA], [{ ...heightOnly, treeId: 'FTA-T0012' }]);
  assertEqual('merge height/species changed=true', mergedH[0].changed, true, failures);
  assertEqual('merge height-only fullDiffCount>0', mergedH[0].fullDiffCount > 0, true, failures);

  const changedB = {
    ...baseA,
    targets: [{ ...baseA.targets[0], occupancy: 'Occasional' }],
    checkedItems: [
      { section: 'Trunk Conditions 主幹狀況', label: 'Poor taper 不良漸尖生長' },
      { section: 'Site Conditions 場地狀況', label: 'Flat 平地' },
      { section: 'Topography 地形', label: 'Raised planter 增高花槽' },
    ],
  };
  const scopeC = compareAssessmentCheckedScope(baseA, changedB);
  assertEqual('scope target occupancy changed', scopeC.targets.changed, true, failures);
  assertEqual('scope checked added raised planter', scopeC.checked.sections.some((g) => g.added.includes('Raised planter 增高花槽')), true, failures);
  assertEqual('scope checked order-insensitive (no removed)', scopeC.checked.removedCount, 0, failures);
  assertEqual('scope checked ignores hidden default Normal vigor', scopeC.checked.sections.some((g) => /vigor/i.test(g.section)), false, failures);
  assertEqual('scope changed sections', scopeC.changedSections.join(','), '目標物評估,已勾選', failures);
  assertEqual('scope diffCount = 1 target cell + 1 added checked', scopeC.diffCount, 2, failures);

  // changedSections follows Form 2 report order: 目標物評估 → 已勾選 → 風險類別 → 緩減措施 → 風險摘要及備註
  const scopeAll = compareAssessmentCheckedScope(baseA, {
    ...changedB,
    risks: [{ ...baseA.risks[0], riskRating: 'High' }],
    mitigations: [{ ...baseA.mitigations[0], measures: 'Others : Prune' }],
    notes: 'changed notes',
  });
  assertEqual('scope changed sections in report order', scopeAll.changedSections.join(','), '目標物評估,已勾選,風險類別,緩減措施,備註', failures);
  // 已勾選 groups follow form position: section only in new Form slots in by page/y
  const scopePos = compareAssessmentCheckedScope(
    { ...baseA, checkedItems: [{ section: 'Trunk Conditions 主幹狀況', label: 'Poor taper 不良漸尖生長', page: 3, y: 500 }] },
    { ...baseA, checkedItems: [
      { section: 'Trunk Conditions 主幹狀況', label: 'Poor taper 不良漸尖生長', page: 3, y: 500 },
      { section: 'Site Conditions 場地狀況', label: 'Flat 平地', page: 2, y: 700 },
    ] },
  );
  assertEqual('scope checked groups in form order', scopePos.checked.sections.map((g) => g.section).join(','), 'Site Conditions 場地狀況,Trunk Conditions 主幹狀況', failures);
  const renderSrc = indexHtml.slice(indexHtml.indexOf('function flRenderAssessmentScope('));
  const renderBody = renderSrc.slice(0, renderSrc.indexOf('\n}\n'));
  const renderOrder = ['Target Assessment 目標物評估', 'flRenderScopeChecked(', 'Risk Categorisation 風險類別', 'Mitigation Measures 緩減措施', '風險摘要及備註</h4>']
    .map((t) => renderBody.indexOf(t));
  assertEqual('render scope blocks in report order', renderOrder.every((v, i) => v >= 0 && (i === 0 || v > renderOrder[i - 1])) && renderBody.split('flRenderScopeChecked(').length === 2, true, failures);

  // 樹木資料 block (樹種、樹高、樹冠闊度、Aggregated DBH 總胸徑、樹木類別已選) is rendered before Target Assessment
  const treeInfoCall = renderBody.indexOf('flRenderTreeInfo(');
  assertEqual('render shows 樹木資料 before Target Assessment', treeInfoCall >= 0 && treeInfoCall < renderBody.indexOf('Target Assessment 目標物評估'), true, failures);
  const extractSrc = readFileSync(join(__dirname, 'form2_extract.mjs'), 'utf8');
  const tiSrcStart = extractSrc.indexOf('export function compareTreeInfoFields(');
  const treeInfoBody = indexHtml.slice(indexHtml.indexOf('function flRenderTreeInfo('), indexHtml.indexOf('function flRenderAssessmentScope('))
    + extractSrc.slice(tiSrcStart, extractSrc.indexOf('\n}\n', tiSrcStart));
  for (const t of ['樹種', '樹高', '樹冠闊度', 'Aggregated DBH (mm) 總胸徑', '樹木類別已選', '舊 Form 2', '新 Form 2', '不同']) {
    assertIncludes('tree info renderer has ' + t, treeInfoBody, t, failures);
  }
  assertEqual('batch + single compare both use flRenderAssessmentScope', indexHtml.split('flRenderAssessmentScope(').length - 1 >= 3, true, failures);

  const tiBase = {
    species: 'Delonix regia', height: 10, spread: 12,
    checkedItems: [{ section: 'Tree Status 樹木類別', label: 'Large Tree (DBH ≥ 500mm or overall height ≥ 9m) 大樹 (胸徑 ≥ 500毫米或高度 ≥ 9米)' }],
  };
  const tiSame = compareAssessmentCheckedScope(tiBase, { ...tiBase, species: 'Delonix regia／鳳凰木', height: '10.0' });
  assertEqual('tree info same (species scientific name, numeric height)', tiSame.treeInfo.changed, false, failures);
  assertEqual('tree info same -> no change', tiSame.changed, false, failures);
  assertEqual('tree info rows order', tiSame.treeInfo.rows.map((r) => r.key).join(','), 'species,height,spread,dbh,treeStatus', failures);
  assertEqual('tree info status shows checked Large Tree', tiSame.treeInfo.rows[4].old.startsWith('Large Tree'), true, failures);
  const tiSpecies = compareAssessmentCheckedScope(tiBase, { ...tiBase, species: 'Ficus microcarpa' });
  assertEqual('tree info species diff affects 有冇改', tiSpecies.changed && tiSpecies.changedSections[0] === '樹種', true, failures);
  const tiHeight = compareAssessmentCheckedScope(tiBase, { ...tiBase, height: 11, spread: 9 });
  assertEqual('tree info height/spread diff sections', tiHeight.changedSections.join(','), '樹高,樹冠闊度', failures);
  const tiStatus = compareAssessmentCheckedScope(tiBase, { ...tiBase, checkedItems: [{ section: 'Tree Status 樹木類別', label: 'Other tree 其他樹木' }] });
  assertEqual('tree info status diff affects 有冇改', tiStatus.treeInfo.rows[4].different && tiStatus.changed, true, failures);
  // 已勾選 counts the status swap as 1 added + 1 removed; the 樹木類別 row must not add a third.
  assertEqual('tree status diff not double counted', tiStatus.diffCount, 2, failures);
  assertEqual('tree status listed first in changed sections', tiStatus.changedSections[0], '樹木類別', failures);

  // Aggregated DBH 總胸徑 (t33u/t34u) is shown in 樹木資料 and counts toward 有冇改
  const tiDbhBase = { ...tiBase, dbh: 540 };
  assertEqual('tree info shows Aggregated DBH', tiSame.treeInfo.rows[3].key === 'dbh' ? 'dbh' : tiSame.treeInfo.rows.map((r) => r.key).join(','), 'dbh', failures);
  const tiDbhSame = compareAssessmentCheckedScope(tiDbhBase, { ...tiDbhBase, dbh: '540' });
  assertEqual('tree info DBH same (number vs string)', tiDbhSame.treeInfo.rows[3].different || tiDbhSame.changed, false, failures);
  const tiDbh = compareAssessmentCheckedScope(tiDbhBase, { ...tiDbhBase, dbh: 560 });
  assertEqual('tree info DBH diff affects 有冇改', tiDbh.treeInfo.rows[3].different && tiDbh.changed, true, failures);
  assertEqual('tree info DBH diff section', tiDbh.changedSections.join(','), 'Aggregated DBH 總胸徑', failures);
  assertEqual('merge DBH-only changed=true', mergeOldNewByTreeId([{ ...tiDbhBase, treeId: 'BE-T0200' }], [{ ...tiDbhBase, treeId: 'BE-T0200', dbh: 541 }])[0].changed, true, failures);

  const bePath = process.env.BE_T0200_PDF || '';
  if (bePath && existsSync(bePath)) {
    const be = await extractForm2Metrics(pdfjsLib, new Uint8Array(readFileSync(bePath)), 'BE-T0200.pdf');
    assertEqual('BE-T0200 treeId', be.treeId, 'BE-T0200', failures);
    assertEqual('BE-T0200 species', be.species, 'Delonix regia', failures);
    assertEqual('BE-T0200 height', Number(be.height), 10, failures);
    assertEqual('BE-T0200 spread', Number(be.spread), 12, failures);
    const beScope = compareAssessmentCheckedScope(be, be);
    assertEqual('BE-T0200 checked Tree Status', /^Large Tree/.test(beScope.treeInfo.rows[4].old), true, failures);
    assertEqual('BE-T0200 Aggregated DBH', Number(be.dbh), 540, failures);
    assertEqual('BE-T0200 tree info DBH row', String(beScope.treeInfo.rows[3].old), '540', failures);
    assertEqual('BE-T0200 vs itself unchanged', beScope.changed, false, failures);
  }

  // t35u: 舊／新對比隱藏 Remove / Restrict，只有呢兩欄唔同唔計目標物差異
  const rrBase = {
    treeId: 'RR-T0001',
    targets: [
      { no: '1', description: 'People', zone: 'Within dripline', occupancy: 'Frequent', remove: 'N', restrict: 'N' },
      { no: '2', description: 'Buildings', zone: 'Within 1.5 X Ht.', occupancy: 'Constant', remove: 'N', restrict: 'N' },
    ],
    mitigations: [
      { no: '1', treePart: 'Whole Tree', measures: 'Reinspection within 12 months', completionDate: '01/01/2027', residualRisk: 'Low' },
      { no: '2', treePart: 'Whole Tree', measures: 'Reinspection within 12 months', completionDate: '01/01/2027', residualRisk: 'Low' },
      { no: '3', treePart: 'Whole Tree', measures: 'Reinspection within 12 months', completionDate: '01/01/2027', residualRisk: 'Low' },
    ],
  };
  const rrNew = { ...rrBase, targets: rrBase.targets.map((t) => ({ ...t, remove: 'Y', restrict: 'Y' })) };
  const rrScope = compareAssessmentCheckedScope(rrBase, rrNew);
  assertEqual('compare target columns hide remove/restrict', rrScope.targets.columns.map((c) => c.key).join(','), 'no,description,zone,occupancy', failures);
  assertEqual('remove/restrict-only difference not a target diff', rrScope.targets.changed || rrScope.targets.diffCount !== 0, false, failures);
  assertEqual('remove/restrict-only difference not 有冇改', rrScope.changed, false, failures);
  const descNew = { ...rrBase, targets: rrBase.targets.map((t, i) => (i === 0 ? { ...t, description: 'Vehicles' } : t)) };
  assertEqual('real target description diff still counted', compareAssessmentCheckedScope(rrBase, descNew).targets.changed, true, failures);

  // t35u: 緩減措施重複行合併
  const mitSame = compareAssessmentCheckedScope(rrBase, rrBase);
  assertEqual('identical mitigation rows collapse to one', mitSame.mitigations.rows.length, 1, failures);
  assertEqual('collapsed mitigation rows not counted', mitSame.mitigations.diffCount, 0, failures);
  const mitNoOnly = { ...rrBase, mitigations: rrBase.mitigations.map((m, i) => ({ ...m, no: String(i + 4) })) };
  const mitNoScope = compareAssessmentCheckedScope(rrBase, mitNoOnly);
  assertEqual('mitigation target number alone is not a difference', mitNoScope.mitigations.changed || mitNoScope.changed, false, failures);
  const mitLater = { ...rrBase, mitigations: rrBase.mitigations.map((m, i) => (i === 2 ? { ...m, residualRisk: 'Moderate' } : m)) };
  const mitLaterScope = compareAssessmentCheckedScope(rrBase, mitLater);
  assertEqual('differing later mitigation row still shown', mitLaterScope.mitigations.rows.map((r) => r.sourceIndex).join(','), '0,2', failures);
  assertEqual('differing later mitigation row counted once', mitLaterScope.mitigations.diffCount, 1, failures);
  assertEqual('differing later mitigation row affects 有冇改', mitLaterScope.changed, true, failures);
  const mitFewer = { ...rrBase, mitigations: rrBase.mitigations.slice(0, 1) };
  assertEqual('missing repeated identical mitigation rows not a difference', compareAssessmentCheckedScope(rrBase, mitFewer).mitigations.changed, false, failures);
  const mitOldLater = { ...rrBase, mitigations: rrBase.mitigations.map((m, i) => (i === 1 ? { ...m, treePart: 'Crown' } : m)) };
  assertEqual('old-side later mitigation row differs is shown', compareAssessmentCheckedScope(mitOldLater, rrBase).mitigations.rows.map((r) => r.sourceIndex).join(','), '0,1', failures);

  // t36u: 勾選一致性
  const pit = { section: 'Location Type 地點類別', label: 'Tree pit/Tree ring 樹穴/樹圈' };
  const large = { section: 'Tree Status 樹木類別', label: 'Large Tree (DBH ≥ 500mm or overall height ≥ 9m) 大樹 (胸徑 ≥ 500毫米或高度 ≥ 9米)' };
  const orangeNoPit = checkForm2TickConsistency({ triage: 'Orange', height: 6, dbh: 200, checkedItems: [] });
  assertEqual('Orange without Tree pit fails', orangeNoPit.ok, false, failures);
  assertEqual('Orange without Tree pit message', orangeNoPit.issues.join('|'), '分流顏色 Orange，但未剔 Tree pit/Tree ring', failures);
  const orangePit = checkForm2TickConsistency({ triage: 'orange', height: 6, dbh: 200, checkedItems: [pit] });
  assertEqual('Orange with Tree pit passes', orangePit.ok, true, failures);
  const yellowNoPit = checkForm2TickConsistency({ triage: 'Yellow', height: 6, dbh: 200, checkedItems: [] });
  assertEqual('Yellow without Tree pit not flagged', yellowNoPit.ok, true, failures);
  const tallNoLarge = checkForm2TickConsistency({ triage: 'Yellow', height: 9, dbh: 200, checkedItems: [] });
  assertEqual('height 9 without Large Tree fails (>= 9)', tallNoLarge.ok, false, failures);
  assertEqual('height >= 9 without Large Tree message', tallNoLarge.issues.join('|'), '樹高 ≥ 9 m 或總胸徑 ≥ 500 mm，但未剔 Large Tree', failures);
  const dbhNoLarge = checkForm2TickConsistency({ triage: 'Yellow', height: 5, dbh: 500, checkedItems: [] });
  assertEqual('DBH 500 without Large Tree fails', dbhNoLarge.ok, false, failures);
  const tallLarge = checkForm2TickConsistency({ triage: 'Yellow', height: '12', dbh: '390', checkedItems: [large] });
  assertEqual('height >= 9 with Large Tree passes', tallLarge.ok, true, failures);
  const smallLarge = checkForm2TickConsistency({ triage: 'Yellow', height: 5, dbh: 200, checkedItems: [large, pit] });
  assertEqual('small tree with Large Tree / Tree pit not reverse-flagged', smallLarge.ok, true, failures);
  const bothFail = checkForm2TickConsistency({ triage: 'Orange', height: 10, dbh: 100, checkedItems: [] });
  assertEqual('Orange tall tree missing both ticks', bothFail.issues.length, 2, failures);

  const be507 = '/workspace/f2cmp/BE-T0507.pdf';
  if (existsSync(be507)) {
    const b = await extractForm2Metrics(pdfjsLib, new Uint8Array(readFileSync(be507)), 'BE-T0507.pdf');
    assertEqual('BE-T0507 treeId', b.treeId, 'BE-T0507', failures);
    assertEqual('BE-T0507 triage', b.triage, 'Yellow', failures);
    assertEqual('BE-T0507 mitigation rows extracted', (b.mitigations || []).length, 3, failures);
    const bScope = compareAssessmentCheckedScope(b, b);
    assertEqual('BE-T0507 identical mitigation rows show one', bScope.mitigations.rows.length, 1, failures);
    assertEqual('BE-T0507 compare target columns', bScope.targets.columns.some((c) => c.key === 'remove' || c.key === 'restrict'), false, failures);
    const bc = checkForm2TickConsistency(b);
    assertEqual('BE-T0507 tick check passes', bc.ok, true, failures);
    assertEqual('BE-T0507 Large Tree extracted', bc.largeTreeTicked, true, failures);
    assertEqual('BE-T0507 Tree pit not ticked', bc.treePitTicked, false, failures);
    assertEqual('BE-T0507 orange rule not applicable', bc.rules[0].applies, false, failures);
    assertEqual('BE-T0507 large rule applies and passes', bc.rules[1].applies && bc.rules[1].pass, true, failures);
  }
  const ftaTick = checkForm2TickConsistency(result);
  assertEqual('FTA-T0012 Tree pit extracted', ftaTick.treePitTicked, true, failures);
  assertEqual('FTA-T0012 Large Tree extracted', ftaTick.largeTreeTicked, true, failures);
  assertEqual('FTA-T0012 tick check passes', ftaTick.ok, true, failures);

  assertIncludes('index imports tick check', indexHtml, 'checkForm2TickConsistency', failures);
  assertIncludes('index shows tick check heading', indexHtml, '勾選一致性檢查', failures);

  // t38u: 相片說明 ↔ 已剔一致性
  const rootWoundTick = { section: 'Root Conditions 根部狀況', label: 'Wounds or mechanical injury 傷痕或機械破損' };
  const trunkWoundTick = { section: 'Trunk Conditions 主幹狀況', label: 'Wounds or mechanical injury 傷痕或機械破損' };
  const branchWoundTick = { section: 'Branch Conditions 樹枝狀況', label: 'Wounds or mechanical injury 傷痕或機械破損' };
  const rootWoundMatch = checkPhotoCaptionTickConsistency({
    photoCaptions: [{ caption: 'Wound on root' }],
    checkedItems: [rootWoundTick],
  });
  assertEqual('wound on root + root tick consistent', rootWoundMatch.summary, '一致', failures);
  assertEqual('wound on root match message', rootWoundMatch.matches.join('|'), '相片 Wound on root 與根部狀況 Wounds or mechanical injury 一致', failures);
  const rootWoundNoTick = checkPhotoCaptionTickConsistency({
    photoCaptions: [{ caption: 'Wound on root close up' }],
    checkedItems: [],
  });
  assertEqual('wound on root without tick inconsistent', rootWoundNoTick.summary, '不一致', failures);
  assertEqual('wound on root without tick message', rootWoundNoTick.issues.join('|'), '相片 Wound on root，但根部狀況未剔 Wounds or mechanical injury', failures);
  const rootTickNoCaption = checkPhotoCaptionTickConsistency({
    photoCaptions: [{ caption: 'Co-dominant branches' }, { caption: 'Whole view' }],
    checkedItems: [rootWoundTick],
  });
  assertEqual('root tick without wound caption inconsistent', rootTickNoCaption.summary, '不一致', failures);
  assertIncludes('root tick without caption message', rootTickNoCaption.issues.join('|'), '根部狀況已剔 Wounds or mechanical injury，但相片沒有 Wound on root', failures);
  const rootNotTrunk = checkPhotoCaptionTickConsistency({
    photoCaptions: [{ caption: 'Wound on root' }],
    checkedItems: [trunkWoundTick],
  });
  assertEqual('wound on root does not satisfy trunk wound tick', rootNotTrunk.ok, false, failures);
  assertEqual('root caption does not match trunk rule', rootNotTrunk.rules.find((x) => x.key === 'rootWound').status, 'caption_without_tick', failures);
  assertEqual('trunk tick still needs trunk caption', rootNotTrunk.rules.find((x) => x.key === 'trunkWound').status, 'tick_without_caption', failures);
  const noCaps = checkPhotoCaptionTickConsistency({
    photoCaptions: [],
    checkedItems: [trunkWoundTick],
  });
  assertEqual('no captions inconclusive summary', noCaps.summary, '沒有相片說明，未能對比', failures);
  assertEqual('no captions inconclusive flag', noCaps.inconclusive, true, failures);
  assertEqual('no captions not marked inconsistent', noCaps.ok, true, failures);

  const ftaCap = checkPhotoCaptionTickConsistency(result);
  assertEqual('FTA-T0012 caption-tick inconclusive', ftaCap.summary, '沒有相片說明，未能對比', failures);
  assertEqual('FTA-T0012 caption-tick not inconsistent', ftaCap.ok, true, failures);

  async function loadPdfRec(path, name) {
    if (!existsSync(path)) return null;
    return extractForm2Metrics(pdfjsLib, new Uint8Array(readFileSync(path)), name);
  }
  const be507Paths = [
    '/home/box/agent-data/agents/6ad33a6d-5dac-4206-8517-e7ae375d1829/attachments/aa1253b67a548946a9dd5e7c9508e7ed52ce629eac612d61be8d02a43536ffcb.pdf',
    '/workspace/f2cmp/BE-T0507.pdf',
  ];
  let be507Rec = null;
  for (const bp of be507Paths) {
    be507Rec = await loadPdfRec(bp, 'BE-T0507.pdf');
    if (be507Rec) break;
  }
  if (be507Rec) {
    const c = checkPhotoCaptionTickConsistency(be507Rec);
    assertEqual('BE-T0507 caption-tick consistent', c.summary, '一致', failures);
    assertEqual('BE-T0507 co-dominant matched', c.rules.find((x) => x.key === 'coDominant').status, 'match', failures);
    assertEqual('BE-T0507 restricted root not a rule/issue', c.issues.some((m) => /Restricted|Root restriction/i.test(m)), false, failures);
  }
  const be200 = await loadPdfRec('/tmp/be-t0200.pdf', 'BE-T0200.pdf');
  if (be200) {
    const c = checkPhotoCaptionTickConsistency(be200);
    assertEqual('BE-T0200 caption-tick consistent', c.summary, '一致', failures);
    assertEqual('BE-T0200 girdling matched', c.rules.find((x) => x.key === 'girdlingRoot').status, 'match', failures);
    assertEqual('BE-T0200 epiphytic matched', c.rules.find((x) => x.key === 'epiphytic').status, 'match', failures);
    assertEqual('BE-T0200 co-dominant matched', c.rules.find((x) => x.key === 'coDominant').status, 'match', failures);
  }
  const ot9 = await loadPdfRec('/workspace/form2-sample-OT-T0009.pdf', 'OT-T0009.pdf');
  if (ot9) {
    const c = checkPhotoCaptionTickConsistency(ot9);
    assertEqual('OT-T0009 caption-tick consistent', c.summary, '一致', failures);
    assertEqual('OT-T0009 branch wound matched', c.rules.find((x) => x.key === 'branchWound').status, 'match', failures);
    assertEqual('OT-T0009 co-dominant matched', c.rules.find((x) => x.key === 'coDominant').status, 'match', failures);
  }
  const ot15 = await loadPdfRec('/workspace/form2-sample-OT-T0015.pdf', 'OT-T0015.pdf');
  if (ot15) {
    const c = checkPhotoCaptionTickConsistency(ot15);
    assertEqual('OT-T0015 caption-tick consistent', c.summary, '一致', failures);
    assertEqual('OT-T0015 exposed root matched', c.rules.find((x) => x.key === 'exposedRoot').status, 'match', failures);
    assertEqual('OT-T0015 restricted root not flagged', c.issues.some((m) => /Restricted|Root restriction/i.test(m)), false, failures);
  }
  const ot7 = await loadPdfRec('/workspace/form2-sample-OT-T0007.pdf', 'OT-T0007.pdf');
  if (ot7) {
    const c = checkPhotoCaptionTickConsistency(ot7);
    assertEqual('OT-T0007 caption-tick consistent', c.summary, '一致', failures);
    assertEqual('OT-T0007 lean matched', c.rules.find((x) => x.key === 'leaningTrunk').status, 'match', failures);
    assertEqual('OT-T0007 co-dominant matched', c.rules.find((x) => x.key === 'coDominant').status, 'match', failures);
  }

  assertIncludes('index imports caption-tick check', indexHtml, 'checkPhotoCaptionTickConsistency', failures);
  assertIncludes('index shows photo captions in compare', indexHtml, 'flRenderPhotoCaptions(oldRec, newRec)', failures);
  assertIncludes('index shows caption-tick heading', indexHtml, '相片說明與已剔一致性', failures);


  assertIncludes('index dual old zone', indexHtml, 'id="flOldZone"', failures);
  assertIncludes('index dual new zone', indexHtml, 'id="flNewZone"', failures);
  assertIncludes('index review paste', indexHtml, 'id="flReviewPaste"', failures);
  assertIncludes('index uses mergeOldNewByTreeId', indexHtml, 'mergeOldNewByTreeId(', failures);
  assertIncludes('index uses evaluateReviewFollowUp', indexHtml, 'evaluateReviewFollowUp(', failures);
}

const report = {
  sample: samplePath,
  got: {
    treeId: result.treeId,
    height: result.height,
    spread: result.spread,
    dbh: result.dbh,
    date: result.date,
    time: result.time,
    last_insp_date: result.last_insp_date,
    triage: result.triage,
    species: result.species,
    officer: result.officer,
    file_ref: result.file_ref,
  },
  expected,
  ok: failures.length === 0,
  failures,
};

console.log(JSON.stringify(report, null, 2));

if (failures.length) {
  console.error('VERIFY FAILED');
  process.exit(1);
}
console.log('VERIFY PASSED');
