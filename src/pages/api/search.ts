import type { APIContext } from "astro";

import { cms } from "@/cms/server";

const maxQueryLength = 100;

export async function GET(context: APIContext) {
	const query = (context.url.searchParams.get("q") ?? "").trim().slice(0, maxQueryLength);

	if (query === "") {
		return Response.json({ hits: [], total: 0 });
	}

	const { hits, total } = await cms.search({ query, page: 1, perPage: 20 });

	return Response.json({
		hits: hits.map(({ document, snippet }) => {
			return { snippet, title: document.title, url: document.url };
		}),
		total,
	});
}
