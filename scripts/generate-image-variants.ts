/**
 * Resizes all images in the media library, for `@/cms/images`. Only creates what is missing, and removes what is not
 * needed anymore, so this is fast when the output folder is kept between builds.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { availableParallelism } from "node:os";
import { extname, join } from "node:path";

import { createSharpImageService, transformWithSharp } from "@acdh-oeaw/cms/images/sharp";
import { log } from "@acdh-oeaw/lib";

const mediaFolder = join("content", "media");
/** In the cache folder of astro, which is kept between builds. */
const outputFolder = join("node_modules", ".astro", "media-variants");

/** Like in the cms, e.g. svg images are not resized. */
const extensions = new Set([".avif", ".gif", ".jpeg", ".jpg", ".png", ".webp"]);

const { sizes } = createSharpImageService().transform!.config;

const ids = await readdir(mediaFolder);

await mkdir(outputFolder, { recursive: true });

for (const id of await readdir(outputFolder)) {
	if (!ids.includes(id)) {
		await rm(join(outputFolder, id), { recursive: true });
	}
}

const queue: Array<{ input: string; output: string }> = [];

for (const id of ids) {
	for (const file of await readdir(join(mediaFolder, id))) {
		if (extensions.has(extname(file).toLowerCase())) {
			queue.push({ input: join(mediaFolder, id, file), output: join(outputFolder, id, file) });
		}
	}
}

let created = 0;

async function work(): Promise<void> {
	for (let item = queue.pop(); item != null; item = queue.pop()) {
		const { input, output } = item;

		const missing = sizes.filter((width) => {
			return !existsSync(join(output, `${String(width)}.webp`));
		});

		if (missing.length === 0) {
			continue;
		}

		const original = await readFile(input);
		await mkdir(output, { recursive: true });

		for (const width of missing) {
			const { body } = await transformWithSharp(original, { format: "webp", resize: "fit", width });
			const path = join(output, `${String(width)}.webp`);
			/** Never leaves incomplete files behind, which would be kept for later builds. */
			await writeFile(`${path}.tmp`, body);
			await rename(`${path}.tmp`, path);
			created += 1;
		}
	}
}

await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, work));

log.success(`Created ${String(created)} resized images.`);
