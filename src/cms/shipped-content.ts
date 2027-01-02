import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { createGitHubClient } from "@acdh-oeaw/cms/storage/github";
import { log } from "@acdh-oeaw/lib";

type GitHubClient = ReturnType<typeof createGitHubClient>;

const blobPathPattern = /^\/git\/blobs\/(?<sha>[\da-f]+)$/;

/**
 * Answers requests for the text of entries from a file, which is created in the docker build by
 * `scripts/generate-shipped-content.ts`. Otherwise, the first visitors after a start have to wait until all entries are
 * loaded from github. Only entries which changed after the build are still requested.
 *
 * Git identifies a text by a checksum of its content, so what is in the file cannot be outdated. Which texts are
 * currently published is still requested from github.
 */
export function withShippedContent(
	client: GitHubClient,
	file = join(process.cwd(), "shipped-content.json"),
): GitHubClient {
	let texts: Promise<Map<string, string>> | undefined;

	async function load(): Promise<Map<string, string>> {
		try {
			return new Map(Object.entries(JSON.parse(await readFile(file, "utf8")) as object));
		} catch (error) {
			/** E.g. when the server is not started from the docker image. Everything is requested from github then. */
			log.warn("Failed to read the content which is shipped with the app.", error);

			return new Map();
		}
	}

	function getTexts(): Promise<Map<string, string>> {
		texts ??= load();

		return texts;
	}

	return {
		...client,
		async request<T>(params: Parameters<GitHubClient["request"]>[0]): Promise<T | undefined> {
			const { method = "GET", path, raw } = params;
			const sha = blobPathPattern.exec(path)?.groups?.sha;

			if (method === "GET" && raw === true && sha != null) {
				const text = (await getTexts()).get(sha);

				if (text != null) {
					return text as T;
				}
			}

			return client.request<T>(params);
		},
		async readBlobs(shas) {
			const known = await getTexts();
			const found = new Map<string, string>();
			const missing: Array<string> = [];

			for (const sha of shas) {
				const text = known.get(sha);

				if (text != null) {
					found.set(sha, text);
				} else {
					missing.push(sha);
				}
			}

			if (missing.length > 0) {
				for (const [sha, text] of await client.readBlobs(missing)) {
					found.set(sha, text);
				}
			}

			return found;
		},
	};
}
