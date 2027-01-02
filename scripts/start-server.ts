/**
 * Starts the server in the docker image, and requests a few pages, so that the first visitors do not have to wait: this
 * loads the list of published files from github, and the data from external services, which are then kept in memory.
 */

import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import { log } from "@acdh-oeaw/lib";

const paths = ["/", "/publications/", "/services/", "/workflows/"];

// oxlint-disable-next-line no-restricted-properties
const baseUrl = `http://127.0.0.1:${process.env.PORT ?? "3000"}`;

async function visit(path: string): Promise<void> {
	const response = await fetch(new URL(path, baseUrl), { signal: AbortSignal.timeout(60_000) });
	await response.arrayBuffer();

	if (!response.ok) {
		throw new Error(`Status ${String(response.status)}.`);
	}
}

async function waitUntilListening(): Promise<void> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			await visit("/api/health/live");
			return;
		} catch (error) {
			if (attempt === 20) {
				throw error;
			}

			await setTimeout(100);
		}
	}
}

await import(pathToFileURL(join(process.cwd(), "server", "entry.mjs")).href);

/** The server works without this as well. */
try {
	await waitUntilListening();

	await Promise.all(
		paths.map(async (path) => {
			try {
				await visit(path);
			} catch (error) {
				log.warn(`Failed to load "${path}" after starting.`, error);
			}
		}),
	);
} catch (error) {
	log.warn("Failed to load pages after starting.", error);
}
