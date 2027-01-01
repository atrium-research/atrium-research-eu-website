import { createUrl } from "@acdh-oeaw/lib";
import type { APIContext } from "astro";

import { routePageIds } from "@/cms/config";
import { tags } from "@/lib/event-tags";

const staticPaths = [
	"/",
	"/blog/",
	"/mailing-list/",
	"/news/",
	"/partners/",
	"/publications/",
	"/services/",
	"/success/",
	"/workflows/",
];

export async function GET(context: APIContext) {
	const { content } = context.locals;

	const [blog, events, news, pages] = await Promise.all([
		content.list("blog"),
		content.list("events"),
		content.list("news"),
		content.list("pages"),
	]);

	const paths = [
		...staticPaths,
		...tags.map((tag) => {
			return `/events/tag/${tag.value}/`;
		}),
		...blog.map((entry) => {
			return `/blog/${entry.id}/`;
		}),
		...events.map((entry) => {
			return `/events/${entry.id}/`;
		}),
		...news.map((entry) => {
			return `/news/${entry.id}/`;
		}),
		...pages
			.filter((entry) => {
				return !routePageIds.has(entry.id);
			})
			.map((entry) => {
				return `/${entry.id}/`;
			}),
	];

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
