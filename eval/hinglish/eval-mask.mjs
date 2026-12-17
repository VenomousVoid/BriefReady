import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGazetteer, maskText } from '../../src/features/dhruv/privacy/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const seedPath = resolve(__dirname, 'seed-messages.json');
const records = JSON.parse(readFileSync(seedPath, 'utf8'));

function normalizeValue(text) {
  return String(text ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function isExpectedFinding(original, expectedValues) {
  const normOriginal = normalizeValue(original);
  if (!normOriginal) return false;
  return expectedValues.some((expected) => {
    const normExpected = normalizeValue(expected);
    return (
      normOriginal === normExpected ||
      normExpected.includes(normOriginal) ||
      normOriginal.includes(normExpected)
    );
  });
}

function isMaskedInResult(expected, result, expectedType) {
  const normExpected = normalizeValue(expected);
  const stillVisible = normalizeValue(result.maskedText).includes(normExpected);
  if (stillVisible) return false;

  const expectedTypes = new Set(expectedType === 'NAME' ? ['PERSON'] : ['PHONE', 'EMAIL']);
  return result.findings.some((finding) => {
    if (!expectedTypes.has(finding.type)) return false;
    const normOrig = normalizeValue(finding.original);
    return (
      normOrig === normExpected ||
      normExpected.includes(normOrig) ||
      normOrig.includes(normExpected)
    );
  });
}

function evaluateMode(label, options) {
  let matchedNames = 0;
  let totalNames = 0;
  let matchedPhoneEmail = 0;
  let totalPhoneEmail = 0;
  let overMaskedWords = 0;

  for (const record of records) {
    const result = maskText(record.text, options);
    const allExpected = [
      ...record.expectedNames,
      ...record.expectedPhones,
      ...record.expectedEmails,
    ];

    for (const name of record.expectedNames) {
      totalNames += 1;
      if (isMaskedInResult(name, result, 'NAME')) {
        matchedNames += 1;
      }
    }

    for (const phone of record.expectedPhones) {
      totalPhoneEmail += 1;
      if (isMaskedInResult(phone, result, 'CONTACT')) {
        matchedPhoneEmail += 1;
      }
    }

    for (const email of record.expectedEmails) {
      totalPhoneEmail += 1;
      if (isMaskedInResult(email, result, 'CONTACT')) {
        matchedPhoneEmail += 1;
      }
    }

    for (const finding of result.findings) {
      if (!isExpectedFinding(finding.original, allExpected)) {
        const words = finding.original.trim().split(/\s+/).filter(Boolean);
        overMaskedWords += Math.max(1, words.length);
      }
    }
  }

  const namePct = totalNames > 0 ? Math.round((matchedNames / totalNames) * 100) : 100;
  const contactPct = totalPhoneEmail > 0 ? Math.round((matchedPhoneEmail / totalPhoneEmail) * 100) : 100;

  return {
    label,
    nameRecall: `${matchedNames}/${totalNames} (${namePct}%)`,
    phoneEmailRecall: `${matchedPhoneEmail}/${totalPhoneEmail} (${contactPct}%)`,
    overMaskedWords,
  };
}

async function main() {
  const gazetteer = await loadGazetteer();
  if (gazetteer.size === 0) {
    console.error('Failed to load starter Indian names gazetteer.');
    process.exit(1);
  }

  const rulesOnly = evaluateMode('Rules only', {
    enableCues: false,
    enableGazetteer: false,
  });
  const rulesPlusGazetteerAndCues = evaluateMode('Rules + gazetteer + cues', {
    enableCues: true,
    enableGazetteer: true,
  });

  console.log(`Hinglish Masking Evaluation (${records.length} seed messages)\n`);
  console.log('| Mode | Name recall | Phone & email recall | Over-masked words |');
  console.log('| --- | --- | --- | --- |');
  for (const row of [rulesOnly, rulesPlusGazetteerAndCues]) {
    console.log(
      `| ${row.label} | ${row.nameRecall} | ${row.phoneEmailRecall} | ${row.overMaskedWords} |`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
