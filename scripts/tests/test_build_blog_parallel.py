"""Exercise parallel Quarto post rendering and failure propagation in build-blog.sh."""

import os
import shutil
import signal
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


class ParallelBuildBlogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / 'scripts').mkdir()
        shutil.copy2(REPO / 'scripts/render-content.py', self.root / 'scripts')
        shutil.copy2(REPO / 'build-blog.sh', self.root)
        self.write('_quarto.yml', 'format: gfm\n')
        self.write('.gitignore', '.rendered-content/\n.blog-cache/\n**/index.md\n**/*.png\n')
        self.posts = [
            Path('src/content/blog/2025/alpha'),
            Path('src/content/blog/2025/beta'),
            Path('src/content/blog/2025/gamma'),
        ]
        for post in self.posts:
            self.write(post / 'index.qmd', f'---\ntitle: {post.name}\n---\nBody\n')
        self.run_command('git', 'init', '-q')
        self.run_command('git', 'add', '.')
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        self.write('bin/Rscript', '#!/bin/sh\necho "R test runtime"\n')
        self.write(
            'bin/quarto',
            """#!/bin/sh
if [ "$1" = "--version" ]; then echo test; exit 0; fi
post=$(basename "$(pwd)")
if [ -n "$BARRIER_DIR" ]; then
  echo "$$" > "$BARRIER_DIR/$post.started"
  waited=0
  while [ "$(ls -1 "$BARRIER_DIR"/*.started 2>/dev/null | wc -l)" -lt "$BARRIER_COUNT" ]; do
    sleep 0.05
    waited=$((waited + 1))
    if [ "$waited" -ge 200 ]; then
      echo "barrier timed out waiting for concurrent workers" >&2
      exit 1
    fi
  done
fi
if [ -n "$HOLD_PID_DIR" ]; then
  echo "$$" > "$HOLD_PID_DIR/$post.pid"
  sleep 30
fi
if [ -n "$FAIL_POST" ] && [ "$post" = "$FAIL_POST" ]; then
  echo "simulated render failure" >&2
  exit 1
fi
printf '%s\\n' '---' "title: $post" '---' 'Body' > index.md
""",
        )
        for file in self.bin.iterdir():
            file.chmod(0o755)
        self.env = {
            **os.environ,
            'PATH': str(self.bin) + ':' + os.environ['PATH'],
            'BUILD_BLOG_JOBS': '3',
        }

    def write(self, path, content):
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content)

    def run_command(self, *command, success=True, extra_env=None):
        env = {**getattr(self, 'env', os.environ), **(extra_env or {})}
        result = subprocess.run(command, cwd=self.root, env=env, capture_output=True, text=True)
        if success:
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        else:
            self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        return result.stdout

    def test_posts_render_in_parallel_and_report_counts(self):
        barrier = self.root / 'barrier'
        barrier.mkdir()
        stdout = self.run_command(
            'bash',
            'build-blog.sh',
            extra_env={'BARRIER_DIR': str(barrier), 'BARRIER_COUNT': '3'},
        )
        self.assertIn('Rendered: 3, Cached: 0', stdout)
        for post in self.posts:
            self.assertTrue((self.root / post / 'index.md').is_file())
        second = self.run_command('bash', 'build-blog.sh')
        self.assertIn('Rendered: 0, Cached: 3', second)

    def test_parallel_failure_is_fatal_and_skips_failed_post_cache(self):
        self.run_command(
            'bash', 'build-blog.sh', '--force', success=False, extra_env={'FAIL_POST': 'beta'}
        )
        hashes = {p.name for p in (self.root / '.blog-cache').glob('*.hash')}
        self.assertFalse(any('beta' in name for name in hashes))

    def test_interrupt_terminates_background_workers(self):
        pid_dir = self.root / 'pids'
        pid_dir.mkdir()
        proc = subprocess.Popen(
            ['bash', 'build-blog.sh', '--force'],
            cwd=self.root,
            env={**self.env, 'HOLD_PID_DIR': str(pid_dir)},
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        deadline = time.monotonic() + 10
        while len(list(pid_dir.glob('*.pid'))) < 3 and time.monotonic() < deadline:
            time.sleep(0.05)
        pids = [int(p.read_text().strip()) for p in pid_dir.glob('*.pid')]
        self.assertEqual(len(pids), 3)
        proc.send_signal(signal.SIGINT)
        proc.wait(timeout=10)
        for pid in pids:
            with self.assertRaises(ProcessLookupError):
                os.kill(pid, 0)
