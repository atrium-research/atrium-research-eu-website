import type { RichTextDocument } from "@acdh-oeaw/cms/schema";
import GithubSlugger from "github-slugger";

/**
 * `<RichText>` of the cms only accepts components for custom blocks. So this replaces nodes which need a component of the
 * website with such blocks, which only exist while rendering:
 *
 * - `siteHeading`: headings with an id, so that links can lead to them.
 * - `siteLink`: links with our link component. Also, text with several marks in a link is one link, instead of several.
 *
 * It also removes the paragraph in list items which only have one, for lists without spacing between items.
 */

interface Node {
	type: string;
	attrs?: Record<string, unknown>;
	content?: Array<Node>;
	marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
	text?: string;
}

function getText(nodes: Array<Node>): string {
	return nodes
		.map((node) => {
			return node.text ?? getText(node.content ?? []);
		})
		.join("");
}

function getHref(node: Node): string | undefined {
	return node.marks?.find((mark) => {
		return mark.type === "link";
	})?.attrs?.href as string | undefined;
}

function groupLinks(nodes: Array<Node>): Array<Node> {
	const result: Array<Node> = [];
	let current: { content: Array<Node>; href: string } | undefined;

	for (const node of nodes) {
		const href = getHref(node);

		if (href == null) {
			current = undefined;
			result.push(node);
			continue;
		}

		if (current?.href !== href) {
			current = { content: [], href };
			result.push({ type: "siteLink", attrs: current });
		}

		current.content.push({
			...node,
			marks: node.marks?.filter((mark) => {
				return mark.type !== "link";
			}),
		});
	}

	return result;
}

function unwrapListItem(content: Array<Node>): Array<Node> {
	const [first, ...rest] = content;

	const isTight =
		first?.type === "paragraph" &&
		rest.every((node) => {
			return node.type === "bulletList" || node.type === "orderedList";
		});

	return isTight ? [...(first.content ?? []), ...rest] : content;
}

/** Includes rich text in custom blocks, so that ids of headings are unique. */
export function prepareRichText(document: RichTextDocument): RichTextDocument {
	const slugger = new GithubSlugger();

	function visit(value: unknown): unknown {
		if (Array.isArray(value)) {
			return value.map(visit);
		}

		if (value == null || typeof value !== "object") {
			return value;
		}

		const node = Object.fromEntries(
			Object.entries(value).map(([key, value]) => {
				return [key, visit(value)];
			}),
		) as unknown as Node;

		switch (node.type) {
			case "heading": {
				const content = groupLinks(node.content ?? []);

				return {
					type: "siteHeading",
					attrs: {
						content,
						id: slugger.slug(getText(node.content ?? [])),
						level: node.attrs?.level,
					},
				};
			}

			case "listItem": {
				return { ...node, content: unwrapListItem(node.content ?? []) };
			}

			case "paragraph": {
				return { ...node, content: groupLinks(node.content ?? []) };
			}

			default: {
				return node;
			}
		}
	}

	return visit(document) as RichTextDocument;
}
