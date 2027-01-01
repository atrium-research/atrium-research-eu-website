/**
 * Removes originals of images in the media library from the build output.
 *
 * Astro keeps the originals of all images which pages rendered on request could use. These pages get images from the
 * `/media` route of the cms instead, see `@/components/media-image.astro`. Files which are linked to are kept.
 *
 * Only run this after `astro build`, for the production docker image.
 */

import { createHash } from "node:crypto";
import { readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";

import { log } from "@acdh-oeaw/lib";

const clientFolder = join("dist", "client");
const assetsFolder = join(clientFolder, "_astro");
const mediaFolder = join("content", "media");

const textExtensions = new Set([".css", ".html", ".js", ".json", ".txt", ".webmanifest", ".xml"]);

async function getFilePaths(folder: string): Promise<Array<string>> {
	const entries = await readdir(folder, { recursive: true, withFileTypes: true });

	return entries
		.filter((entry) => {
			return entry.isFile();
		})
		.map((entry) => {
			return join(entry.parentPath, entry.name);
		});
}

async function getHash(path: string): Promise<string> {
	return createHash("sha256")
		.update(await readFile(path))
		.digest("hex");
}

const originals = new Set<string>();

for (const path of await getFilePaths(mediaFolder)) {
	if (basename(path) !== "index.json") {
		originals.add(await getHash(path));
	}
}

/** The website itself uses some images which are in the media library as well, e.g. logos. */
for (const path of [...(await getFilePaths("public")), ...(await getFilePaths("src"))]) {
	originals.delete(await getHash(path));
}

const candidates = new Map<string, string>();

for (const path of await getFilePaths(assetsFolder)) {
	if (!textExtensions.has(extname(path)) && originals.has(await getHash(path))) {
		candidates.set(basename(path), path);
	}
}

for (const path of await getFilePaths(clientFolder)) {
	if (textExtensions.has(extname(path))) {
		const content = await readFile(path, "utf-8");

		for (const name of candidates.keys()) {
			if (content.includes(name)) {
				candidates.delete(name);
			}
		}
	}
}

let size = 0;

for (const path of candidates.values()) {
	size += (await stat(path)).size;
	await rm(path);
}

log.success(
	`Removed ${String(candidates.size)} originals of images (${String(Math.round(size / 1e6))} MB).`,
);
