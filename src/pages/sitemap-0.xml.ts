import { createUrl } from "@acdh-oeaw/lib";
import type { APIContext } from "astro";

import { getPagePaths } from "@/lib/get-page-paths";

export async function GET(context: APIContext) {
	const paths = await getPagePaths(context.locals.content);

	/** Ids only have characters which are safe in xml, and in urls. */
	const urls = paths.toSorted().map((pathname) => {
		return `<url><loc>${String(createUrl({ baseUrl: import.meta.env.SITE, pathname }))}</loc></url>`;
	});

	const body = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...urls,
		"</urlset>",
	].join("");

	return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
