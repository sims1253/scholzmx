// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import remarkMath from 'remark-math';
import rehypeTemml from './src/lib/markdown/rehype-temml.ts';
import mathFont from './src/lib/markdown/math-font.ts';
import { lightCodeTheme, darkCodeTheme } from './src/lib/shiki-themes.mjs';
import rehypeInitial from './src/lib/markdown/rehype-initial.ts';
import rehypeImageSizes from './src/lib/markdown/rehype-image-sizes.ts';
import remarkMarginNotes from './src/lib/markdown/remark-margin-notes.ts';
import { unified } from '@astrojs/markdown-remark';
import pagefind from 'astro-pagefind';

// https://astro.build/config
export default defineConfig({
  site: 'https://scholzmx.com',
  // Preserve the existing spaces between inline elements across the Astro 7 upgrade.
  compressHTML: true,
  redirects: {
    // Preserve legacy blog post URLs from live site
    '/post/building-bayesim-intro/': '/blog/2023/04-26-building-bayesim/',
    '/post/how-to-make-your-simulation-study-reproducible/':
      '/blog/2022/11-03-how-to-make-your-simulation-study-reproducible/',
    '/post/kumaraswamy-custom-brms-family/': '/blog/2022/03-14-kumaraswamy-custom-brms-family/',
    '/post/simulating-dags/': '/blog/2022/01-26-simulating-dags/',
    '/post/gsoc-2017-postmorten-part-2-org-application/': '/blog/2017/gsoc_postmortem_2/',
    '/post/gsoc-2017-postmorten-part-1-overview/': '/blog/2017/gsoc_postmortem_1/',
    '/post/april-community-team-update/': '/blog/2017/april-community-update/',
    '/post/coalas-call-for-chefs/': '/blog/2017/coala-call-for-chefs/',
    '/post/the-birth-of-a-coala/': '/blog/2017/birth-of-coala/',
    // Redirect old blog listing page to new one
    '/post/': '/blog/',
  },
  // The recipe layouts on trial are for the preview, not for search engines.
  integrations: [
    sitemap({ filter: (page) => !page.includes('/recipes/in/') }),
    pagefind(),
    mathFont(),
  ],
  // Enable automatic image optimization
  image: {
    layout: 'constrained',
    breakpoints: [393, 640, 800, 1024, 1280],
    service: {
      entrypoint: 'astro/assets/services/sharp',
      config: {
        // ~268 megapixels cap (same default as Sharp). Prevents pathological inputs.
        limitInputPixels: 268402689,
      },
    },
    domains: [],
    remotePatterns: [],
  },

  // Use Astro's native markdown processing with math support and Gruvbox themes
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath, remarkMarginNotes],
      rehypePlugins: [
        rehypeTemml,
        rehypeImageSizes,
        // Folders under src/content/ whose pages open with a drop-cap initial
        [rehypeInitial, { collections: { blog: 'serious', recipes: 'personal' } }],
      ],
    }),
    shikiConfig: {
      // Kanagawa Lotus and Dragon, with any token below 4.5:1 deepened (src/lib/shiki-themes.mjs)
      themes: {
        light: lightCodeTheme,
        dark: darkCodeTheme,
      },
      wrap: false,
    },
  },

  // Optimize performance
  build: {
    // Inline stylesheets under 4 kB, so they block no request; the shared one stays a cached file
    inlineStylesheets: 'auto',
  },

  // Reduce bundle size and improve loading
  vite: {
    css: {
      transformer: 'lightningcss',
      lightningcss: {
        targets: { chrome: 100 << 16, firefox: 100 << 16, safari: 15 << 16, edge: 100 << 16 },
      },
    },
    build: {
      // Enable CSS code splitting
      cssCodeSplit: true,
      // Optimize build performance
      cssMinify: 'lightningcss',
      rolldownOptions: {
        output: {
          // Optimize chunk size and reduce main thread blocking
          assetFileNames: (assetInfo) => {
            const name =
              assetInfo && assetInfo.names && assetInfo.names[0] ? assetInfo.names[0] : '';
            const info = name.split('.');
            const ext = info[info.length - 1] || '';
            if (/png|jpe?g|svg|gif|tiff|bmp|ico/i.test(ext)) {
              return `img/[name]-[hash][extname]`;
            }
            if (/css/i.test(ext)) {
              return `css/[name]-[hash][extname]`;
            }
            return `assets/[name]-[hash][extname]`;
          },
        },
      },
    },
  },
});
