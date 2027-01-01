/** Collects the text of all entries, by the checksum which git uses for it, for `@/cms/shipped-content`. */

import { createHash } from "node:crypto";
import { glob, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { log } from "@acdh-oeaw/lib";

/** Everything in `dist` is copied to the docker image. Only `dist/client` is public. */
const outputFile = join("dist", "shipped-content.json");

const texts: Record<string, string> = {};

for await (const file of glob("content/**/index.json")) {
	const content = await readFile(file);
	const sha = createHash("sha1")
		.update(`blob ${String(content.byteLength)}\0`)
		.update(content)
		.digest("hex");

	texts[sha] = content.toString("utf8");
}

await writeFile(outputFile, JSON.stringify(texts));

log.success(`Collected ${String(Object.keys(texts).length)} entries.`);
