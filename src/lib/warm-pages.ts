import { request } from "node:http";

import { log } from "@acdh-oeaw/lib";

import { cms } from "@/cms/server";
import { env } from "@/config/env.config";
import { getPagePaths } from "@/lib/get-page-paths";

/** Leaves room for visitors. */
const concurrency = 2;

/** Read by the node.js adapter as well. */
// oxlint-disable-next-line no-restricted-properties
const port = process.env.PORT ?? 3000;

let isPending = false;
let isWarm = false;

/** Sent like by the proxy, because the public url is part of the cache key. */
function visit(pathname: string): Promise<void> {
	const { host, protocol } = new URL(env.PUBLIC_APP_BASE_URL);

	return new Promise((resolve, reject) => {
		request(
			{
				headers: { host, "x-forwarded-host": host, "x-forwarded-proto": protocol.slice(0, -1) },
				host: "127.0.0.1",
				path: pathname,
				port,
				signal: AbortSignal.timeout(60_000),
			},
			(response) => {
				response.resume();
				response.on("end", resolve);
				response.on("error", reject);
			},
		)
			.on("error", reject)
			.end();
	});
}

async function visitAll(): Promise<void> {
	const paths = await getPagePaths(cms.createReader());

	async function work(): Promise<void> {
		for (let path = paths.shift(); path != null; path = paths.shift()) {
			// oxlint-disable-next-line no-await-in-loop
			await visit(path);
		}
	}

	await Promise.all(Array.from({ length: concurrency }, work));
}

/**
 * Renders all pages once, so that they are cached before the first visitor comes. Does not wait, and does not fail.
 *
 * Afterwards, only checks for the latest revision. The cms does this at most every ten seconds, and pages which are not
 * cached, e.g. after publishing, would otherwise have to wait for github.
 */
export function warmPages(): void {
	if (isPending) {
		return;
	}

	isPending = true;

	const task = isWarm ? cms.storage.resolve(cms.storage.publishedRef) : visitAll();

	task
		.then(() => {
			isWarm = true;
		})
		.catch((error: unknown) => {
			log.error("Failed to warm up pages.", error);
		})
		.finally(() => {
			isPending = false;
		});
}
