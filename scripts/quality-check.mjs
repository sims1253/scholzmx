import { spawn } from 'node:child_process';

function runScript(script) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const chunks = [];
    const child = spawn('bun', ['run', script], { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => chunks.push(chunk));
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      resolve({
        script,
        code: code ?? 1,
        signal,
        durationMs: Math.round(performance.now() - start),
        output: Buffer.concat(chunks).toString('utf8'),
      });
    });
  });
}

async function runSequence(scripts) {
  const results = [];
  for (const script of scripts) {
    const result = await runScript(script);
    results.push(result);
    if (result.code !== 0) break;
  }
  return results;
}

// Two balanced lanes avoid thrashing 4-vCPU CI runners while hiding the fast checks behind
// `astro check` + `oxlint --type-aware` (which needs `.astro/types.d.ts` from `typecheck`).
const groups = await Promise.all([
  runSequence(['typecheck', 'lint:js']),
  runSequence(['test:lint-rules', 'test:markdown', 'lint:css', 'format:check']),
]);

const results = groups.flat();
const isCI = process.env.GITHUB_ACTIONS === 'true';
let failed = false;

for (const result of results) {
  const status = result.code === 0 ? 'ok' : `exit ${result.signal || result.code}`;
  const header = `${result.script} (${status}, ${(result.durationMs / 1000).toFixed(2)}s)`;
  if (isCI) {
    console.log(`::group::${header}`);
    if (result.output) process.stdout.write(result.output);
    console.log('::endgroup::');
  } else {
    console.log(`▸ ${header}`);
    if (result.code !== 0 && result.output) process.stdout.write(result.output);
  }
  if (result.code !== 0) {
    failed = true;
    if (isCI) console.error(`::error::${result.script} failed (${status})`);
  }
}

if (failed) process.exit(1);
