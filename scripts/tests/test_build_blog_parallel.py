"""Exercise parallel Quarto post rendering and failure propagation in build-blog.sh."""

import os
import shutil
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
if [ -n "$MOCK_RENDER_SLEEP" ]; then sleep "$MOCK_RENDER_SLEEP"; fi
if [ -n "$FAIL_POST" ] && [ "$(basename "$(pwd)")" = "$FAIL_POST" ]; then
  echo "simulated render failure" >&2
  exit 1
fi
printf '%s\\n' '---' "title: $(basename "$(pwd)")" '---' 'Body' > index.md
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
        start = time.monotonic()
        stdout = self.run_command('bash', 'build-blog.sh', extra_env={'MOCK_RENDER_SLEEP': '0.4'})
        elapsed = time.monotonic() - start
        self.assertIn('Rendered: 3, Cached: 0', stdout)
        # Three 0.4s renders running concurrently should finish well under the 1.2s serial time.
        self.assertLess(elapsed, 1.0, f'Expected parallel rendering, took {elapsed:.2f}s')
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
