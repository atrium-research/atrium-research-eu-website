import { createUrl } from "@acdh-oeaw/lib";

export const prerender = true;

export function GET() {
	const url = String(createUrl({ baseUrl: import.meta.env.SITE, pathname: "/sitemap-0.xml" }));

	const body = [
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		`<sitemap><loc>${url}</loc></sitemap>`,
		"</sitemapindex>",
	].join("");

	return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
