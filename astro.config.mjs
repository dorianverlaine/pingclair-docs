// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import { copyFile } from 'node:fs/promises';

// Starlight always emits the sitemap as `sitemap-index.xml` plus numbered
// chunks (`sitemap-0.xml`), and `filenameBase` only renames that pair. Crawlers
// and the agent-readiness checks look for `/sitemap.xml`, so publish a copy of
// the generated index under that name instead of hand-maintaining a second one.
// It is registered after Starlight because build hooks run in integration
// order, and Starlight is what writes the index this hook copies.
const sitemapAlias = {
	name: 'sitemap-alias',
	hooks: {
		'astro:build:done': async ({ dir }) => {
			await copyFile(new URL('sitemap-index.xml', dir), new URL('sitemap.xml', dir));
		},
	},
};

// `site` is the origin used in canonical URLs, the sitemap, `llms.txt`, and
// `robots.txt`. It has to match the domain the Worker is bound to.
export default defineConfig({
	site: 'https://pingclair.com',
	integrations: [
		starlight({
			title: 'Pingclair',
			description:
				'Documentation for Pingclair, an HTTP reverse proxy, Layer 4 TCP router, and static file server written in Rust.',
			logo: {
				src: './src/assets/logo.png',
				alt: 'Pingclair',
				// The artwork already carries the wordmark, so the site title next
				// to it would say the same thing twice.
				replacesTitle: true,
			},
			favicon: '/favicon.png',
			// Two scripts ride in the built page rather than at the edge. WebMCP
			// feature-detects and does nothing where the browser has no
			// `navigator.modelContext`. The analytics beacon is here because this
			// Worker runs before the asset server (`run_worker_first`), so
			// Cloudflare's automatic Web Analytics injection never reaches the HTML
			// it serves — without this the dashboard under-reports page views by an
			// order of magnitude.
			head: [
				{ tag: 'script', attrs: { src: '/webmcp.js', type: 'module' } },
				{
					tag: 'script',
					attrs: {
						src: 'https://static.cloudflareinsights.com/beacon.min.js',
						type: 'module',
						'data-cf-beacon': '{"token":"1b11ea7c3e4442a99a67e75f4d553c08"}',
					},
				},
			],
			customCss: ['./src/styles/theme.css'],
			components: {
				// Adds rel="alternate" links for the .txt and .md twins of each
				// page, and keeps only one table of contents in the DOM.
				Head: './src/components/Head.astro',
				// Adds the "Copy page" action next to the page title.
				PageTitle: './src/components/PageTitle.astro',
				// Theme and language pickers as menus rather than native selects.
				ThemeSelect: './src/components/ThemeSelect.astro',
				LanguageSelect: './src/components/LanguageSelect.astro',
				// Previous/next as a line of links rather than two large cards.
				Pagination: './src/components/Pagination.astro',
				// Adds the project links and release line below the pagination.
				Footer: './src/components/Footer.astro',
			},
			// The default locale lives at the site root, so it is configured under
			// the `root` key. Listing it as `en` instead would make Starlight look
			// for English pages in an `en/` directory and leave the sidebar empty.
			defaultLocale: 'root',
			// 🌐 Menu order is English, then Traditional Chinese. `LanguageSelect.astro`
			// renders the entries in the order they appear here.
			locales: {
				root: { label: 'English', lang: 'en' },
				// 🌐 Traditional Chinese uses Starlight’s standard locale key.
				'zh-TW': { label: '繁體中文', lang: 'zh-TW' },
			},
			// Shiki ships no Caddyfile grammar. The fences stay `caddyfile` so the
			// server repository's documentation tests recognize them, and the alias
			// gives them shell-compatible highlighting (# comments, shell-like
			// quoting) instead of falling back to plain text.
			expressiveCode: {
				// Same pair the reference uses, so the syntax colours match.
				themes: ['github-light-default', 'dark-plus'],
				shiki: {
					langAlias: { caddyfile: 'shellscript' },
				},
			},
			social: [
				{
					icon: 'github',
					label: 'GitHub',
					href: 'https://github.com/dorianverlaine/pingclair',
				},
			],
			editLink: {
				baseUrl: 'https://github.com/dorianverlaine/pingclair-docs/edit/main/',
			},
			sidebar: [
				{
					label: 'Start',
					translations: {
						'zh-TW': '開始',
					},
					items: [{ autogenerate: { directory: 'start' } }],
				},
				{
					label: 'Concepts',
					translations: {
						'zh-TW': '核心概念',
					},
					items: [{ autogenerate: { directory: 'concepts' } }],
				},
				{
					label: 'Guides',
					translations: {
						'zh-TW': '操作指南',
					},
					items: [{ autogenerate: { directory: 'guides' } }],
				},
				{
					label: 'Reference',
					translations: {
						'zh-TW': '參考手冊',
					},
					items: [{ autogenerate: { directory: 'reference' } }],
				},
				{
					label: 'Project',
					translations: {
						'zh-TW': '專案資訊',
					},
					items: [{ autogenerate: { directory: 'project' } }],
				},
			],
		}),
		sitemapAlias,
	],
});
