import { log } from "@acdh-oeaw/lib";

import { cms } from "@/cms/server";

let isWarm = false;
let isPending = false;

/**
 * Loads all content into the memory of the server, so that the first visitors after a deployment do not wait for github.
 * Does not wait, and does not fail. Tries again with the next call, when it did not work.
 */
export function warmContent(): void {
	if (isWarm || isPending) {
		return;
	}

	isPending = true;

	const reader = cms.createReader();

	Promise.all([
		reader.list("blog"),
		reader.list("events"),
		reader.list("media"),
		reader.list("news"),
		reader.list("pages"),
		reader.list("partners"),
		reader.singleton("indexPage"),
	])
		.then(() => {
			isWarm = true;
		})
		.catch((error: unknown) => {
			log.error("Failed to load content.", error);
		})
		.finally(() => {
			isPending = false;
		});
}
