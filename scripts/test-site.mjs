import { spawn } from 'node:child_process';
import { preview } from 'astro';

function runScript(script, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('bun', ['run', script], { stdio: 'inherit', env });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${script} failed (${signal || code})`));
    });
  });
}

// Let the OS select an unused port and pass the actual URL to both audit tools.
const server = await preview({ server: { host: '127.0.0.1', port: 0 } });
try {
  const env = { ...process.env, SITE_TEST_URL: `http://127.0.0.1:${server.port}` };
  const target = process.argv[2];
  const scripts = !target || target === 'test:audits' ? ['test:browser', 'a11y'] : [target];
  const results = await Promise.allSettled(scripts.map((script) => runScript(script, env)));
  const failures = results.filter((result) => result.status === 'rejected');
  if (failures.length > 0) {
    throw new Error(failures.map((failure) => failure.reason.message).join('; '));
  }
} finally {
  await server.stop();
}
