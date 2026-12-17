import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGazetteer, maskText } from '../../src/features/dhruv/privacy/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '../..');
const seedPath = resolve(__dirname, 'seed-messages.json');

function loadDotEnvIfPresent() {
  const envPath = resolve(rootDir, '.env');
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const rawValue = trimmed.slice(eqIdx + 1).trim();
    const value = rawValue.replace(/^["']|["']$/g, '');
    if (!(key in process.env) && value) {
      process.env[key] = value;
    }
  }
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function createExtractor() {
  const endpointUrl = process.env.EVAL_API_URL?.trim();
  if (endpointUrl) {
    return {
      mode: `HTTP (${endpointUrl})`,
      async extract(maskedText) {
        const res = await fetch(endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ maskedText }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${body?.error?.code || res.statusText}`);
        }
        return body;
      },
      async verify(extracted, maskedText) {
        const { verifyQuotes } = await this.loadVerifier();
        return verifyQuotes(extracted, maskedText);
      },
      verifier: null,
      async loadVerifier() {
        if (!this.verifier) {
          const { createServer } = await import('vite');
          const server = await createServer({
            root: rootDir,
            server: { middlewareMode: true },
            appType: 'custom',
            logLevel: 'silent',
          });
          this.verifier = {
            ...(await server.ssrLoadModule('/src/lib/logic/verifyQuotes.ts')),
            close: () => server.close(),
          };
        }
        return this.verifier;
      },
      async close() {
        if (this.verifier?.close) {
          await this.verifier.close();
        }
      },
    };
  }

  const { createServer } = await import('vite');
  const server = await createServer({
    root: rootDir,
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
  const extractMod = await server.ssrLoadModule('/api/extract.ts');
  const verifyMod = await server.ssrLoadModule('/src/lib/logic/verifyQuotes.ts');

  return {
    mode: `api/extract handler (${process.env.GEMINI_MODEL})`,
    async extract(maskedText) {
      let statusCode = 200;
      let jsonBody;
      const req = {
        method: 'POST',
        body: { maskedText },
        headers: { 'x-forwarded-for': '127.0.0.1' },
      };
      const res = {
        setHeader() {},
        status(code) {
          statusCode = code;
          return this;
        },
        json(payload) {
          jsonBody = payload;
        },
      };
      await extractMod.default(req, res);
      if (statusCode !== 200) {
        throw new Error(`Extract failed (${statusCode}): ${jsonBody?.error?.code || 'UNKNOWN'}`);
      }
      return jsonBody;
    },
    async verify(extracted, maskedText) {
      return verifyMod.verifyQuotes(extracted, maskedText);
    },
    async close() {
      await server.close();
    },
  };
}

async function main() {
  loadDotEnvIfPresent();

  const endpointUrl = process.env.EVAL_API_URL?.trim();
  const hasGeminiEnv = Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_MODEL?.trim());
  if (!endpointUrl && !hasGeminiEnv) {
    console.error(
      'Missing extraction configuration. Set GEMINI_API_KEY and GEMINI_MODEL in .env (or set EVAL_API_URL) before running npm run eval:hinglish:extract.',
    );
    process.exit(1);
  }

  const delayMs = Number.parseInt(process.env.EVAL_DELAY_MS ?? '13000', 10);
  const waitMs = Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : 13000;
  const records = JSON.parse(readFileSync(seedPath, 'utf8'));
  await loadGazetteer();

  const runner = await createExtractor();
  let totalItems = 0;
  let verifiedItems = 0;

  try {
    console.log(`Hinglish Extraction Evaluation via ${runner.mode} (${records.length} seed messages)\n`);
    console.log('| ID | Script | Returned items | Quotes verified | Share passed |');
    console.log('| --- | --- | --- | --- | --- |');

    for (let i = 0; i < records.length; i += 1) {
      const record = records[i];
      const { maskedText } = maskText(record.text);
      const extracted = await runner.extract(maskedText);
      const verified = await runner.verify(extracted, maskedText);

      const nonEmptyQuotes = verified.items.filter((item) => item.quote.trim().length > 0);
      // Compare with extracted items that originally provided a non-empty quote:
      const originalQuotedCount = extracted.items.filter((item) => item.quote.trim().length > 0).length;
      const passedCount = nonEmptyQuotes.length;
      const share = originalQuotedCount > 0 ? Math.round((passedCount / originalQuotedCount) * 100) : 0;

      totalItems += originalQuotedCount;
      verifiedItems += passedCount;

      console.log(
        `| ${record.id} | ${record.script} | ${extracted.items.length} | ${passedCount}/${originalQuotedCount} | ${share}% |`,
      );

      if (i < records.length - 1 && waitMs > 0) {
        await sleep(waitMs);
      }
    }

    const totalShare = totalItems > 0 ? ((verifiedItems / totalItems) * 100).toFixed(1) : '0.0';
    console.log(`\nTotal verified quotes: ${verifiedItems}/${totalItems} (${totalShare}%)`);
  } finally {
    await runner.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
