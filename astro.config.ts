import { fileURLToPath } from "node:url";

import { cacheKeyQueryParams, cms } from "@acdh-oeaw/cms/astro";
import mdx from "@astrojs/mdx";
import node from "@astrojs/node";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import { defineConfig, memoryCache } from "astro/config";
import { loadEnv } from "vite";

// import { createConfig as createMdxConfig } from "./src/config/mdx.config";

const day = 24 * 60 * 60;

const env = loadEnv(import.meta.env.MODE, process.cwd(), "");

/**
 * Private variables are read from `process.env`, which astro does not populate from `.env` files.
 * Public variables must not be added, because they would take precedence over changed `.env` files
 * when the dev server restarts.
 */
for (const [key, value] of Object.entries(env)) {
	if (!key.startsWith("PUBLIC_")) {
		// oxlint-disable-next-line no-restricted-properties
		process.env[key] = value;
	}
}

export default defineConfig({
	adapter: node({
		/** Uploads in the cms are limited to 20 mb. */
		bodySizeLimit: 20 * 1024 * 1024,
		mode: "standalone",
	}),
	base: env.PUBLIC_APP_BASE_PATH,
	/**
	 * In memory, which is enough for a single replica. Other query parameters do not change pages, so they are not part of
	 * the cache key.
	 */
	cache: { provider: memoryCache({ query: { include: [...cacheKeyQueryParams] } }) },
	integrations: [
		icon({
			/** @see https://www.astroicon.dev/reference/configuration/#include */
			include: {
				lucide: [
					"check",
					"chevron-down",
					"chevron-right",
					"file-text",
					// "linkedin",
					"mail",
					"menu",
					"message-circle",
					"search",
					"square-arrow-left",
					"triangle-alert",
					// "twitter",
					"x",
					// "youtube",
				],
				simpleIcons: ["bluesky", "linkedin", "x", "youtube"],
			},
		}),
		/** Only needed to make the astro jsx runtime work correctly. */
		mdx(),
		/** Only needed for the admin ui of the cms. */
		react({
			/**
			 * Restricted to script files: in vite 8 this is also used as `vite:oxc`'s jsx refresh
			 * filter, which would otherwise try to parse json files in `content` as javascript.
			 * Using regular expressions, because `@vitejs/plugin-react` appends `{?*,}` to globs to
			 * allow query strings, where `?` is a glob wildcard, so `*.js` would match `*.json`.
			 */
			include: [/\/src\/cms\/.+\.[jt]sx?$/],
		}),
		cms({
			brand: { icon: "/icon.svg", logo: "/icon.svg", name: "ATRIUM" },
			config: "./src/cms/config.ts",
			server: "./src/cms/server.ts",
		}),
	],
	/** Use `@/lib/compile-mdx.ts` instead of astro's built-in markdown processor. */
	// // @ts-expect-error Astro types are incomplete.
	// markdown: {
	// 	...(await createMdxConfig()),
	// 	gfm: false,
	// 	smartypants: false,
	// 	syntaxHighlight: false,
	// },
	output: "server",
	prefetch: {
		defaultStrategy: "hover",
		prefetchAll: true,
	},
	redirects: {
		"/blog/Reusing bibliographic content": {
			destination: "/blog/reusing-bibliographic-content",
			status: 301,
		},
		"/events": {
			destination: "/events/tag/all/",
			status: 307,
		},
	},
	/**
	 * Publishing removes the pages which show the changed content from the cache. `swr` keeps pages up while github is not
	 * available.
	 */
	routeRules: {
		"/[...path]": { maxAge: day, swr: 7 * day },
		/** These depend on more than the path. */
		"/_image": { maxAge: 0 },
		"/api/[...path]": { maxAge: 0 },
	},
	scopedStyleStrategy: "where",
	security: {
		/**
		 * Trust `Host` and `X-Forwarded-*` headers only for the app's own domain. Without this,
		 * astro uses `localhost` as the request origin, which breaks the origin check for form
		 * submissions, and for changes in the cms.
		 */
		allowedDomains: env.PUBLIC_APP_BASE_URL
			? [{ hostname: new URL(env.PUBLIC_APP_BASE_URL).hostname }]
			: [],
	},
	server: {
		port: 3000,
	},
	site: env.PUBLIC_APP_BASE_URL,
	vite: {
		plugins: [
			tailwindcss(),
			{
				name: "public-env",
				/** Runs again when `.env` files change, unlike the rest of this file. */
				config(_config, { mode }) {
					const publicEnv = loadEnv(mode, process.cwd(), "PUBLIC_");

					return { define: { __PUBLIC_ENV__: JSON.stringify(publicEnv) } };
				},
			},
		],
		resolve: {
			/**
			 * Mirrors `compilerOptions.paths` in `tsconfig.json`. Astro only reads those when
			 * `compilerOptions.baseUrl` is set, which `oxlint-tsgolint` does not support.
			 */
			alias: {
				"@/": fileURLToPath(new URL("./src/", import.meta.url)),
				"~/": fileURLToPath(new URL("./", import.meta.url)),
			},
		},
	},
});
