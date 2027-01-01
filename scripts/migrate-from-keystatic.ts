/**
 * One-off migration of content, and assets, from keystatic to `@acdh-oeaw/cms`.
 *
 * Reads a checkout which still has the keystatic content, and replaces the `content` folder of this one. Can be run
 * again when content has changed in the meantime:
 *
 * ```
 * git worktree add --detach ../keystatic-content origin/main
 * node ./scripts/migrate-from-keystatic.ts ../keystatic-content
 * ```
 *
 * TODO: Delete this script, and the dev dependencies `remark-gfm`, `remark-mdx`, `remark-parse`, `unified`, `yaml`, and
 * `@types/mdast`, once the migration is merged.
 */

import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";

import { typographyConfig } from "@acdh-oeaw/mdx-lib";
import type { Nodes, Root } from "mdast";
import withGfm from "remark-gfm";
import withMdx from "remark-mdx";
import fromMarkdown from "remark-parse";
import withTypographicQuotes from "remark-smartypants";
import sharp from "sharp";
import { unified } from "unified";
import { parse as parseYaml } from "yaml";

import { config } from "../src/cms/config.ts";

type Json = Record<string, unknown>;

interface Mark {
	type: string;
	attrs?: Json;
}

interface TextNode {
	type: "text";
	text: string;
	marks?: Array<Mark>;
}

interface ElementNode {
	type: string;
	attrs?: Json;
	content?: Array<RichTextNode>;
}

type RichTextNode = ElementNode | TextNode;

interface Document {
	type: "doc";
	content: Array<ElementNode>;
}

const [source] = process.argv.slice(2);

if (source == null) {
	throw new Error(
		"Usage: node ./scripts/migrate-from-keystatic.ts <checkout-with-keystatic-content>",
	);
}

const contentFolder = join(source, "content", "en");
const assetsFolder = join(source, "public", "assets", "content", "assets", "en");
const assetsPath = "/assets/content/assets/en/";
const outputFolder = "content";

/** Things an editor should have a look at. */
const notes: Array<string> = [];

/* oxlint-disable typescript/switch-exhaustiveness-check */

/* ------------------------------------------------------------------------------------------------
 * media
 * ---------------------------------------------------------------------------------------------- */

interface MediaEntry {
	id: string;
	filename: string;
	contentType: string;
	size: number;
	width?: number;
	height?: number;
	source: string;
	isUsed: boolean;
	alts: Map<string, number>;
}

const contentTypes: Record<string, { type: string; extension: string }> = {
	gif: { type: "image/gif", extension: "gif" },
	jpeg: { type: "image/jpeg", extension: "jpg" },
	png: { type: "image/png", extension: "png" },
	svg: { type: "image/svg+xml", extension: "svg" },
	webp: { type: "image/webp", extension: "webp" },
};

function slugify(value: string): string {
	return value
		.normalize("NFKD")
		.replaceAll(/\p{M}/gu, "")
		.toLowerCase()
		.replaceAll(/[^a-z0-9]+/g, "-")
		.replaceAll(/^-+|-+$/g, "");
}

function truncate(value: string, length: number): string {
	return value.slice(0, length).replace(/-+$/, "");
}

/** Names given by keystatic, i.e. of image fields. */
const genericName = /^(?:\d{1,2}|bannerimage|image|logo)$/i;

/** By path in the old assets folder. Identical files share one entry. */
const media = new Map<string, MediaEntry>();

async function readMedia(): Promise<void> {
	const files = (await readdir(assetsFolder, { recursive: true, withFileTypes: true }))
		.filter((file) => {
			return file.isFile();
		})
		.map((file) => {
			return join(file.parentPath, file.name).slice(assetsFolder.length + 1);
		})
		.sort();

	const byHash = new Map<string, Array<string>>();

	for (const file of files) {
		const hash = createHash("sha256")
			.update(await readFile(join(assetsFolder, file)))
			.digest("hex");
		byHash.set(hash, [...(byHash.get(hash) ?? []), file]);
	}

	for (const [hash, paths] of byHash) {
		const path = join(assetsFolder, paths[0]!);
		const content = await readFile(path);

		/** Prefer names given by people. Otherwise, use the name of the entry. */
		const named = paths.find((path) => {
			return !genericName.test(basename(path, extname(path)));
		});
		const folders = new Set(paths.map(dirname));
		const name = slugify(
			named != null
				? basename(named, extname(named))
				: folders.size === 1
					? basename(dirname(paths[0]!))
					: paths.some((path) => {
								return basename(path).startsWith("banner");
						  })
						? "banner-image"
						: "image",
		);
		const id = `${truncate(name, 40) || "file"}-${hash.slice(0, 6)}`;

		let type = { type: "application/pdf", extension: "pdf" };
		let size: { width: number; height: number } | undefined;

		if (content.subarray(0, 5).toString("latin1") !== "%PDF-") {
			/** File extensions are not always right. */
			const metadata = await sharp(content).metadata();
			const contentType = contentTypes[metadata.format];

			if (contentType == null) {
				throw new Error(`Unsupported file type "${metadata.format}" of "${path}".`);
			}

			type = contentType;
			size = { width: metadata.autoOrient.width, height: metadata.autoOrient.height };
		}

		const entry: MediaEntry = {
			id,
			filename: `${truncate(name, 80) || "file"}.${type.extension}`,
			contentType: type.type,
			size: content.byteLength,
			...size,
			source: path,
			isUsed: false,
			alts: new Map(),
		};

		for (const path of paths) {
			media.set(path, entry);
		}
	}
}

function getMedia(path: string): MediaEntry {
	if (!path.startsWith(assetsPath)) {
		throw new Error(`Unexpected asset path "${path}".`);
	}

	const key = path.slice(assetsPath.length);
	const entry = media.get(key) ?? media.get(decodeURIComponent(key));

	if (entry == null) {
		throw new Error(`Missing asset "${path}".`);
	}

	entry.isUsed = true;

	return entry;
}

async function writeMedia(): Promise<void> {
	for (const entry of new Set(media.values())) {
		if (!entry.isUsed) {
			notes.push(`media: "${entry.source.slice(assetsFolder.length + 1)}" is not used, left out.`);
			continue;
		}

		const { id, filename, contentType, size, width, height } = entry;
		const folder = join(outputFolder, "media", id);
		const key = `content/media/${id}/${filename}`;

		await write(`media/${id}`, {
			alt: getDefaultAlt(entry),
			filename,
			contentType,
			size,
			...(width != null ? { width, height } : {}),
			storage: "repo",
			key,
		});
		await copyFile(entry.source, join(folder, filename), constants.COPYFILE_FICLONE);
	}
}

/** The text which is used most often. */
function getDefaultAlt(entry: MediaEntry): string {
	return (
		[...entry.alts].sort((a, z) => {
			return z[1] - a[1];
		})[0]?.[0] ?? ""
	);
}

/* ------------------------------------------------------------------------------------------------
 * rich text
 * ---------------------------------------------------------------------------------------------- */

const processor = unified()
	.use(fromMarkdown)
	.use(withMdx)
	.use(withGfm)
	.use(withTypographicQuotes, typographyConfig.en);

interface JsxElement {
	type: "mdxJsxFlowElement" | "mdxJsxTextElement";
	name: string | null;
	attributes: Array<{ type: string; name: string; value?: string | { value: string } | null }>;
	children: Array<Nodes>;
}

const jsxBlocks = new Set([
	"Figure",
	"Grid",
	"GridItem",
	"LinkButton",
	"Thumbnail",
	"Tweet",
	"Video",
]);

function isJsx(node: unknown): node is JsxElement {
	const { type } = node as { type: string };

	return type === "mdxJsxFlowElement" || type === "mdxJsxTextElement";
}

function getProps(element: JsxElement): Json {
	return Object.fromEntries(
		element.attributes.map(({ name, value }) => {
			if (value != null && typeof value === "object") {
				/** Object literals, which are not always valid json, in files from our own repository. */
				// oxlint-disable-next-line typescript/no-implied-eval, typescript/no-unsafe-call
				return [name, new Function(`return (${value.value});`)() as unknown];
			}

			return [name, value];
		}),
	);
}

let entryIds: Record<string, Set<string>> = {};
/** The entry which is being converted. */
let current = "";

interface Link {
	discriminant: string;
	value?: string;
}

function fixHref(href: string): string {
	if (/^[^\s/:@]+@[^\s/:@]+$/.test(href)) {
		notes.push(`${current}: added missing "mailto:" to link "${href}".`);

		return `mailto:${href}`;
	}

	/** Markdown, which was pasted into the url, e.g. `[https://example.org](https://example.org)`. */
	if (/^(?:%5B|[([])/i.test(href)) {
		const url = /https?:\/\/[^\s()[\]]+?(?=%5D|[\s()[\]]|$)/i.exec(href)?.[0];

		if (url != null) {
			notes.push(`${current}: repaired link "${href}".`);

			return url;
		}
	}

	return href;
}

/** Returns `undefined` for links without url. */
function getHref(link: Link): string | undefined {
	const { discriminant, value } = link;

	if (discriminant === "index-page") {
		return "/";
	}

	if (value == null || value === "") {
		return undefined;
	}

	switch (discriminant) {
		case "external": {
			return normalizeUrl(value);
		}

		case "download": {
			return `entry:media/${getMedia(value).id}`;
		}

		default: {
			if (entryIds[discriminant]?.has(value) !== true) {
				const url = discriminant === "pages" ? `/${value}/` : `/${discriminant}/${value}/`;
				notes.push(`${current}: link to "${url}", which does not exist.`);

				return url;
			}

			return `entry:${discriminant}/${value}`;
		}
	}
}

function normalizeUrl(url: string): string {
	if (url.startsWith(assetsPath)) {
		return `entry:media/${getMedia(url).id}`;
	}

	/** Local paths become links to entries, so that they are checked. */
	const match = /^\/(?:(blog|events|news)\/)?([^#/?]+)\/?(?:#(.+))?$/.exec(url);

	if (match != null) {
		const [, collection = "pages", id = "", hash] = match;

		if (entryIds[collection]?.has(id) === true) {
			return `entry:${collection}/${id}${hash != null ? `#${hash}` : ""}`;
		}

		notes.push(`${current}: link to "${url}", which does not exist.`);
	}

	return fixHref(url);
}

/** Inline content, in which images, and block components, are still to be lifted out of the paragraph. */
type Inline = RichTextNode | { type: "lifted"; block: ElementNode };

function toInline(nodes: Array<Nodes>, marks: Array<Mark> = []): Array<Inline> {
	return nodes.flatMap((node): Array<Inline> => {
		if (isJsx(node)) {
			if (node.name === "Link") {
				const href = getHref(getProps(node).link as Link);

				if (href == null) {
					notes.push(`${current}: removed link without url from "${toText(node.children)}".`);

					return toInline(node.children, marks);
				}

				return toInline(node.children, [...marks, { type: "link", attrs: { href } }]);
			}

			return toJsxBlock(node).map((block) => {
				return { type: "lifted", block };
			});
		}

		switch (node.type) {
			case "text": {
				return [createText(node.value, marks)];
			}

			case "strong": {
				return toInline(node.children, [...marks, { type: "bold" }]);
			}

			case "emphasis": {
				return toInline(node.children, [...marks, { type: "italic" }]);
			}

			case "delete": {
				return toInline(node.children, [...marks, { type: "strike" }]);
			}

			case "inlineCode": {
				return [createText(node.value, [...marks, { type: "code" }])];
			}

			case "link": {
				return toInline(node.children, [
					...marks,
					{ type: "link", attrs: { href: normalizeUrl(node.url) } },
				]);
			}

			case "break": {
				return [{ type: "hardBreak" }];
			}

			case "image": {
				return [{ type: "lifted", block: createFigure(node.url, node.alt ?? "", "stretch") }];
			}

			case "mdxTextExpression": {
				/** E.g. `{" "}`. */
				const text = /^\s*(["'])(\s*)\1\s*$/.exec(node.value)?.[2];

				if (text != null) {
					return [createText(text, marks)];
				}
			}
		}

		throw new Error(`${current}: unsupported inline node "${node.type}".`);
	});
}

/** Marks are unique, e.g. for bold in bold text. */
function createText(value: string, marks: Array<Mark>): TextNode {
	const unique = [
		...new Map(
			marks.map((mark) => {
				return [mark.type, mark];
			}),
		).values(),
	];

	return {
		type: "text",
		text: value.replaceAll(/[\t\n\r ]+/g, " "),
		...(unique.length > 0 ? { marks: unique } : {}),
	};
}

function toText(nodes: Array<Nodes>): string {
	return nodes
		.map((node) => {
			return "value" in node ? node.value : "children" in node ? toText(node.children) : "";
		})
		.join("");
}

/** Merges text with the same marks, and removes whitespace at the start, and end, of lines. */
function cleanInline(nodes: Array<RichTextNode>): Array<RichTextNode> {
	const result: Array<RichTextNode> = [];

	for (const node of nodes) {
		const previous = result.at(-1);

		if (
			isText(node) &&
			previous != null &&
			isText(previous) &&
			JSON.stringify(previous.marks) === JSON.stringify(node.marks)
		) {
			previous.text = `${previous.text}${node.text}`.replaceAll(/ +/g, " ");
		} else {
			result.push({ ...node });
		}
	}

	for (const [index, node] of result.entries()) {
		if (!isText(node)) {
			continue;
		}

		const previous = result[index - 1];
		const next = result[index + 1];

		if (previous == null || !isText(previous)) {
			node.text = node.text.replace(/^ +/, "");
		}

		if (next == null || !isText(next)) {
			node.text = node.text.replace(/ +$/, "");
		}
	}

	const visible = result.filter((node) => {
		return !isText(node) || node.text !== "";
	});

	while (visible.at(-1)?.type === "hardBreak") {
		visible.pop();
	}

	while (visible[0]?.type === "hardBreak") {
		visible.shift();
	}

	return visible.length === result.length ? visible : cleanInline(visible);
}

function isText(node: RichTextNode): node is TextNode {
	return node.type === "text";
}

/** Splits at images, and block components, which cannot be in a paragraph. */
function toParagraphs(nodes: Array<Nodes>): Array<ElementNode> {
	const blocks: Array<ElementNode> = [];
	let inline: Array<RichTextNode> = [];

	function flush(): void {
		const content = cleanInline(inline);

		if (content.length > 0) {
			blocks.push({ type: "paragraph", content });
		}

		inline = [];
	}

	for (const node of toInline(nodes)) {
		if (node.type === "lifted") {
			flush();
			blocks.push((node as { block: ElementNode }).block);
		} else {
			inline.push(node);
		}
	}

	flush();

	return blocks;
}

function toBlocks(nodes: Array<Nodes>): Array<ElementNode> {
	return nodes.flatMap((node): Array<ElementNode> => {
		if (isJsx(node)) {
			return jsxBlocks.has(node.name ?? "") ? toJsxBlock(node) : toParagraphs([node]);
		}

		switch (node.type) {
			case "paragraph": {
				return toParagraphs(node.children);
			}

			case "heading": {
				const content = cleanInline(
					toInline(node.children).map((item) => {
						if (item.type === "lifted") {
							throw new Error(`${current}: block in heading.`);
						}

						return item;
					}),
				);

				return content.length > 0
					? [{ type: "heading", attrs: { level: node.depth }, content }]
					: [];
			}

			case "list": {
				return [
					{
						type: node.ordered === true ? "orderedList" : "bulletList",
						...(node.ordered === true && node.start != null && node.start !== 1
							? { attrs: { start: node.start } }
							: {}),
						content: node.children.map((item) => {
							const content = toBlocks(item.children);

							return {
								type: "listItem",
								content: content.length > 0 ? content : [{ type: "paragraph" }],
							};
						}),
					},
				];
			}

			case "blockquote": {
				return [{ type: "blockquote", content: toBlocks(node.children) }];
			}

			case "thematicBreak": {
				return [{ type: "horizontalRule" }];
			}

			case "table": {
				return [
					{
						type: "table",
						content: node.children.map((row, index) => {
							return {
								type: "tableRow",
								content: row.children.map((cell) => {
									const content = toParagraphs(cell.children);

									return {
										type: index === 0 ? "tableHeader" : "tableCell",
										content: content.length > 0 ? content : [{ type: "paragraph" }],
									};
								}),
							};
						}),
					},
				];
			}
		}

		throw new Error(`${current}: unsupported node "${node.type}".`);
	});
}

function createFigure(
	src: string,
	alt: string,
	alignment: string,
	caption: Array<ElementNode> = [],
): ElementNode {
	const entry = getMedia(src);
	/** Captions cannot have tables. There are some with a single cell, which only has text. */
	const paragraphs = caption.flatMap((block) => {
		const rows = block.type === "table" ? (block.content as Array<ElementNode>) : [];
		const cells = rows[0]?.content;

		return rows.length === 1 && cells?.length === 1
			? ((cells[0] as ElementNode).content as Array<ElementNode>)
			: [block];
	});

	if (alt.trim() !== "") {
		entry.alts.set(alt.trim(), (entry.alts.get(alt.trim()) ?? 0) + 1);
	}

	return {
		type: "figure",
		attrs: {
			image: entry.id,
			alt: alt.trim(),
			alignment,
			...(paragraphs.length > 0 ? { caption: createDocument(paragraphs) } : {}),
		},
	};
}

function toJsxBlock(element: JsxElement): Array<ElementNode> {
	const props = getProps(element);

	switch (element.name) {
		case "Figure": {
			if (props.src == null) {
				notes.push(`${current}: removed figure without image.`);

				return toBlocks(element.children);
			}

			return [
				createFigure(
					props.src as string,
					(props.alt as string | undefined) ?? "",
					(props.alignment as string | undefined) ?? "stretch",
					toBlocks(element.children),
				),
			];
		}

		case "Grid": {
			const items = (element.children as Array<unknown>).filter(isJsx).map((item) => {
				if (item.name !== "GridItem") {
					throw new Error(`${current}: unexpected "${String(item.name)}" in grid.`);
				}

				return {
					alignment: (getProps(item).alignment as string | undefined) ?? "stretch",
					content: createDocument(toBlocks(item.children)),
				};
			});

			if (items.length === 0) {
				notes.push(`${current}: removed empty grid.`);

				return [];
			}

			return [
				{
					type: "grid",
					attrs: { layout: props.layout, alignment: props.alignment ?? "stretch", items },
				},
			];
		}

		case "LinkButton": {
			const link = props.link as Link;
			const href = getHref(link);

			if (href == null) {
				notes.push(`${current}: removed link button "${String(props.label)}" without url.`);

				return [];
			}

			const entry = /^entry:([^/]+)\/(.+)$/.exec(href);

			return [
				{
					type: "linkButton",
					attrs: {
						label: (props.label as string).trim(),
						link: [
							entry == null
								? { type: "url", data: { href } }
								: {
										type: entry[1] === "media" ? "download" : entry[1],
										data: { id: entry[2] },
									},
						],
					},
				},
			];
		}

		case "Thumbnail": {
			return [
				{
					type: "thumbnail",
					attrs: {
						image: getMedia(props.src as string).id,
						content: createDocument(toBlocks(element.children)),
					},
				},
			];
		}

		case "Tweet": {
			return [{ type: "tweet", attrs: { id: props.id } }];
		}

		case "Video": {
			if (toText(element.children).trim() !== "") {
				notes.push(`${current}: removed text in video, which was not shown.`);
			}

			return [
				{
					type: "video",
					attrs: {
						provider: props.provider,
						id: props.id,
						...(props.startTime != null ? { startTime: props.startTime } : {}),
					},
				},
			];
		}
	}

	throw new Error(`${current}: unsupported component "${String(element.name)}".`);
}

function createDocument(content: Array<ElementNode>): Document {
	return { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] };
}

async function toRichText(markdown: string): Promise<Document> {
	const tree = (await processor.run(processor.parse(markdown))) as Root;

	return createDocument(moveCaptions(separateHeadings(toBlocks(tree.children))));
}

function hasOnlyMark(block: ElementNode | undefined, type: string): boolean {
	return (
		block?.type === "paragraph" &&
		block.content?.length === 1 &&
		block.content.every((node) => {
			return (
				isText(node) &&
				node.marks?.some((mark) => {
					return mark.type === type;
				}) === true
			);
		})
	);
}

/** Bold text in the last line of a paragraph is the title of the next one. */
function separateHeadings(blocks: Array<ElementNode>): Array<ElementNode> {
	return blocks.flatMap((block) => {
		const content = block.content ?? [];
		const title = { type: "paragraph", content: content.slice(-1) };

		if (
			block.type !== "paragraph" ||
			content.at(-2)?.type !== "hardBreak" ||
			!hasOnlyMark(title, "bold")
		) {
			return [block];
		}

		const end = content.findLastIndex((node, index) => {
			return index < content.length - 1 && node.type !== "hardBreak";
		});

		notes.push(`${current}: moved bold text in the last line to its own paragraph.`);

		return [{ ...block, content: content.slice(0, end + 1) }, title];
	});
}

/** In this entry, captions are paragraphs after the figures. */
function moveCaptions(blocks: Array<ElementNode>): Array<ElementNode> {
	if (current !== "blog/exploring-computer-vision-in-archaeology") {
		return blocks;
	}

	return blocks.flatMap((block, index) => {
		const next = blocks[index + 1];
		const previous = blocks[index - 1];

		if (isFigureWithoutCaption(block) && hasOnlyMark(next, "italic")) {
			const content = (next!.content as Array<TextNode>).map(({ text }) => {
				return { type: "text" as const, text };
			});

			notes.push(`${current}: moved caption into figure.`);

			return [
				{
					...block,
					attrs: { ...block.attrs, caption: createDocument([{ type: "paragraph", content }]) },
				},
			];
		}

		return isFigureWithoutCaption(previous) && hasOnlyMark(block, "italic") ? [] : [block];
	});
}

function isFigureWithoutCaption(block: ElementNode | undefined): boolean {
	return block?.type === "figure" && block.attrs?.caption == null;
}

/** Once all texts are known: only keep those which differ from the one in the media library. */
function removeDefaultAlts(value: unknown): void {
	if (Array.isArray(value)) {
		value.forEach(removeDefaultAlts);
	} else if (value != null && typeof value === "object") {
		const { type, attrs } = value as Partial<ElementNode>;

		if (type === "figure" && attrs != null) {
			const entry = [...media.values()].find((entry) => {
				return entry.id === attrs.image;
			})!;

			if (attrs.alt === "" || attrs.alt === getDefaultAlt(entry)) {
				delete attrs.alt;
			}
		}

		Object.values(value).forEach(removeDefaultAlts);
	}
}

/* ------------------------------------------------------------------------------------------------
 * entries
 * ---------------------------------------------------------------------------------------------- */

/** What the cms does when saving an entry, so that the first edit of an entry only changes what was edited. */
function normalise(data: Json): Json {
	let count = 0;

	function visit(value: unknown, key?: string): unknown {
		if (typeof value === "string") {
			return key === "text" ? value : value.replaceAll("&nbsp;", " ").trim();
		}

		if (Array.isArray(value)) {
			return value.map((item) => {
				return visit(item);
			});
		}

		if (value != null && typeof value === "object") {
			const id = "type" in value && "data" in value ? { id: `section-${String(++count)}` } : {};

			return {
				...id,
				...Object.fromEntries(
					Object.entries(value).map(([key, value]) => {
						return [key, visit(value, key)];
					}),
				),
			};
		}

		return value;
	}

	return visit(data) as Json;
}

/** In the order of the fields in the schema. */
function sortFields(path: string, data: Json): Json {
	const collection = path.split("/")[0]!;

	if (!Object.hasOwn(config.collections, collection)) {
		return data;
	}

	const fields = Object.keys(
		config.collections[collection as keyof typeof config.collections].fields,
	);

	return Object.fromEntries(
		Object.entries(data).toSorted(([a], [z]) => {
			return fields.indexOf(a) - fields.indexOf(z);
		}),
	);
}

async function write(path: string, data: Json): Promise<void> {
	const folder = join(outputFolder, path);

	await mkdir(folder, { recursive: true });
	/** The same format as the cms. */
	await writeFile(join(folder, "index.json"), `${JSON.stringify(data, null, "\t")}\n`);
}

async function readJson(path: string): Promise<Json> {
	return JSON.parse(await readFile(join(contentFolder, path), "utf-8")) as Json;
}

async function readMdx(path: string): Promise<{ data: Json; content: string }> {
	const file = await readFile(join(contentFolder, path), "utf-8");
	const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(file);

	/** Dates are strings in the default schema of `yaml`. */
	return match != null
		? { data: parseYaml(match[1]!) as Json, content: match[2]! }
		: { data: {}, content: file };
}

function toData(data: Json, content?: Document): Json {
	return Object.fromEntries(
		Object.entries({ ...data, ...(content != null ? { content } : {}) })
			.filter(([, value]) => {
				return value != null;
			})
			.map(([key, value]) => {
				return [
					key,
					(key === "image" || key === "bannerImage") && typeof value === "string"
						? getMedia(value).id
						: value,
				];
			}),
	);
}

const collections = ["blog", "events", "news", "pages", "partners"];

/** All files are written in the end, so that nothing is lost if anything fails. */
const output = new Map<string, Json>();

await readMedia();

for (const collection of collections) {
	entryIds = { ...entryIds, [collection]: new Set(await readdir(join(contentFolder, collection))) };
}

for (const collection of collections) {
	for (const id of entryIds[collection]!) {
		current = `${collection}/${id}`;

		if (collection === "partners") {
			output.set(current, toData(await readJson(`${current}/index.json`)));
		} else {
			const { data, content: markdown } = await readMdx(`${current}/index.mdx`);

			const content = await toRichText(markdown);

			/** Keystatic accepted whitespace. */
			if (typeof data.summary === "string" && data.summary.trim() === "") {
				const paragraph = content.content.find((block) => {
					return block.type === "paragraph";
				});
				data.summary = (paragraph?.content ?? [])
					.map((node) => {
						return isText(node) ? node.text : " ";
					})
					.join("");
				notes.push(`${current}: used the first paragraph as the missing summary.`);
			}

			output.set(current, toData(data, content));
		}
	}
}

interface Discriminated {
	discriminant: string;
	value: Json;
}

function toSections(items: Array<Discriminated>): Array<Json> {
	return items.map(({ discriminant, value }) => {
		return {
			type: discriminant,
			data: Array.isArray(value?.links)
				? { ...value, links: toSections(value.links as Array<Discriminated>) }
				: (value ?? {}),
		};
	});
}

{
	current = "index-page";

	const { hero, latest, videos } = (await readJson("index-page/index.json")) as {
		hero: Json & { images: Array<string> };
		latest: { items: Array<{ item: { discriminant: string; value: string } }> };
		videos: Json;
	};
	const { content } = await readMdx("index-page/main/content.mdx");

	output.set(current, {
		hero: {
			...hero,
			images: hero.images.map((path) => {
				return getMedia(path).id;
			}),
		},
		main: { content: await toRichText(content) },
		videos,
		latest: latest.items.map(({ item }) => {
			return { type: item.discriminant, data: { id: item.value } };
		}),
	});
}

{
	current = "imprint";

	const { privacyPolicy } = (await readJson("imprint/index.json")) as { privacyPolicy: Json };
	const { content } = await readMdx("imprint/privacyPolicy/content.mdx");

	output.set(current, { privacyPolicy: { ...privacyPolicy, content: await toRichText(content) } });
}

{
	const { links } = (await readJson("navigation/index.json")) as { links: Array<Discriminated> };

	output.set("navigation", { links: toSections(links) });
}

for (const name of ["metadata", "social-media"]) {
	output.set(name, await readJson(`${name}/index.json`));
}

removeDefaultAlts([...output.values()]);

await rm(outputFolder, { recursive: true, force: true });

for (const [path, data] of output) {
	await write(path, sortFields(path, normalise(data)));
}

await writeMedia();

// oxlint-disable-next-line no-console
console.log(
	[
		`Migrated ${String(output.size)} entries, and ${String(media.size)} files to ${String(new Set(media.values()).size)} media entries.`,
		...notes,
	].join("\n"),
);
