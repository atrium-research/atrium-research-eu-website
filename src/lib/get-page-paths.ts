import type { Reader } from "@acdh-oeaw/cms";

import { type config, routePageIds } from "@/cms/config";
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

/** All public pages. */
export async function getPagePaths(reader: Reader<typeof config>): Promise<Array<string>> {
	const [blog, events, news, pages] = await Promise.all([
		reader.list("blog"),
		reader.list("events"),
		reader.list("news"),
		reader.list("pages"),
	]);

	return [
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
}
