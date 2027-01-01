import {
	block,
	collection,
	createMediaCollection,
	defineConfig,
	fields,
	hasRichTextContent,
	optional,
	singleton,
} from "@acdh-oeaw/cms/schema";
import * as v from "valibot";

import {
	eventTags,
	figureAlignments,
	gridAlignments,
	gridLayouts,
	partnerKinds,
	socialMediaKinds,
	videoGridLayouts,
	videoProviders,
} from "./options.ts";

/**
 * Loaded by the server, by the admin ui in the browser, and by `acdh-cms check-content` in plain node.js. So this must
 * not import server-only code, and cannot use import aliases.
 */

const required = [v.minLength<string, 1>(1)];

/**
 * Typed explicitly, because the types of blocks are not inferred when the `validation` of `fields.blocks()` has generic
 * actions like `v.minLength(1)`.
 */
// oxlint-disable-next-line typescript/no-explicit-any
type Items = Array<any>;

function minItems(count: number) {
	return v.minLength<Items, number>(count);
}

/** Ids of pages which would clash with routes of the app, or the cms. */
const reservedPageIds = new Set(["404", "500", "admin", "api", "media", "preview"]);

/** Pages which only provide the title, image, and introduction for routes of the app. */
export const routePageIds = new Set([
	"blog",
	"events",
	"news",
	"partners",
	"publications",
	"services",
	"workflows",
]);

const text = {
	marks: ["bold", "italic", "strike", "code", "superscript", "subscript", "link"],
	nodes: ["heading", "bulletList", "orderedList", "blockquote", "horizontalRule", "table"],
	headingLevels: [2, 3, 4, 5],
	linkCollections: ["blog", "events", "news", "pages", "media"],
} as const;

const caption = {
	marks: ["bold", "italic", "link"],
	linkCollections: ["blog", "events", "news", "pages", "media"],
} as const;

/**
 * Exactly one of several kinds of link. There is no field for this, so it is a list of blocks which must have one item.
 */
const link = fields.blocks({
	label: "Link",
	description: "Add exactly one.",
	blocks: {
		url: block({
			label: "URL",
			fields: { href: fields.url({ label: "URL", allowRelative: true }) },
		}),
		blog: block({
			label: "Blog post",
			fields: { id: fields.reference({ label: "Blog post", collection: "blog" }) },
		}),
		events: block({
			label: "Event",
			fields: { id: fields.reference({ label: "Event", collection: "events" }) },
		}),
		news: block({
			label: "News",
			fields: { id: fields.reference({ label: "News", collection: "news" }) },
		}),
		pages: block({
			label: "Page",
			fields: { id: fields.reference({ label: "Page", collection: "pages" }) },
		}),
		download: block({
			label: "Download",
			fields: { id: fields.reference({ label: "File", collection: "media" }) },
		}),
	},
	validation: [minItems(1), v.maxLength<Items, 1, string>(1, "Add exactly one link.")],
});

const figure = block({
	label: "Figure",
	fields: {
		image: fields.image({ label: "Image" }),
		alt: optional(
			fields.textarea({
				label: "Alternative text",
				description: "Only needed to replace the alternative text in the media library.",
			}),
		),
		alignment: fields.select({
			label: "Alignment",
			options: figureAlignments,
			defaultValue: "stretch",
		}),
		caption: optional(fields.richText({ label: "Caption", ...caption })),
	},
});

const linkButton = block({
	label: "Link button",
	fields: { label: fields.text({ label: "Label", validation: required }), link },
});

const thumbnail = block({
	label: "Thumbnail",
	fields: {
		image: fields.image({ label: "Image" }),
		content: fields.richText({ label: "Content", ...text }),
	},
});

const tweet = block({
	label: "Tweet",
	fields: { id: fields.text({ label: "Tweet ID", validation: required }) },
});

const video = block({
	label: "Video",
	fields: {
		provider: fields.select({
			label: "Provider",
			options: videoProviders,
			defaultValue: "youtube",
		}),
		id: fields.text({ label: "Video ID", validation: required }),
		startTime: optional(fields.number({ label: "Start time (seconds)", integer: true })),
	},
});

const grid = block({
	label: "Grid",
	fields: {
		layout: fields.select({ label: "Layout", options: gridLayouts, defaultValue: "two-columns" }),
		alignment: fields.select({
			label: "Vertical alignment",
			options: gridAlignments,
			defaultValue: "stretch",
		}),
		items: fields.array(
			fields.object({
				label: "Grid item",
				fields: {
					alignment: fields.select({
						label: "Vertical alignment",
						options: gridAlignments,
						defaultValue: "stretch",
					}),
					content: fields.richText({
						label: "Content",
						...text,
						blocks: { figure, linkButton, thumbnail, tweet, video },
					}),
				},
			}),
			{ label: "Grid items", validation: [v.minLength(1)] },
		),
	},
});

const content = fields.richText({
	label: "Content",
	...text,
	blocks: { figure, grid, linkButton, thumbnail, tweet, video },
});

const title = fields.text({ label: "Title", validation: required });
const summary = fields.textarea({ label: "Summary", validation: required });
const image = fields.image({ label: "Image" });
const bannerImage = optional(
	fields.image({ label: "Banner image", description: "Defaults to the image." }),
);
const publicationDate = fields.date({ label: "Publication date" });

const navigationLink = block({
	label: "Link",
	fields: {
		label: fields.text({ label: "Label", validation: required }),
		href: fields.url({ label: "URL", allowRelative: true }),
	},
});

const navigationPage = block({
	label: "Page",
	fields: {
		label: fields.text({ label: "Label", validation: required }),
		id: fields.reference({ label: "Page", collection: "pages" }),
	},
});

const navigationSeparator = block({ label: "Separator", fields: {} });

export const config = defineConfig({
	/** Public pages are prerendered, so they have another version in `src/pages/preview`, which shows drafts. */
	previewPath: "/preview",
	/** Every push to `main` starts a deployment, which uploads do not need: the cms serves new files itself. */
	commitMessage({ action, label }) {
		const message = `content: ${action} ${label}`;

		return action === "upload" ? `${message} [skip ci]` : message;
	},
	collections: {
		blog: collection({
			label: "Blog",
			path: "content/blog",
			slug: { from: "title" },
			sort: { field: "publicationDate", direction: "desc" },
			contentField: "content",
			fields: {
				title,
				publicationDate,
				image,
				bannerImage,
				authors: fields.array(fields.text({ label: "Name", validation: required }), {
					label: "Authors",
					validation: [v.minLength(1)],
				}),
				summary,
				content,
			},
			preview({ id }) {
				return `/blog/${id}/`;
			},
		}),
		events: collection({
			label: "Events",
			path: "content/events",
			slug: { from: "title" },
			sort: { field: "date", direction: "desc" },
			contentField: "content",
			fields: {
				title,
				tags: fields.multiSelect({ label: "Tags", options: eventTags }),
				publicationDate,
				date: fields.date({ label: "Start date" }),
				endDate: optional(fields.date({ label: "End date" })),
				location: fields.text({ label: "Location", validation: required }),
				image,
				bannerImage,
				summary,
				content,
			},
			preview({ id }) {
				return `/events/${id}/`;
			},
		}),
		news: collection({
			label: "News",
			path: "content/news",
			slug: { from: "title" },
			sort: { field: "publicationDate", direction: "desc" },
			contentField: "content",
			fields: { title, publicationDate, image, bannerImage, summary, content },
			preview({ id }) {
				return `/news/${id}/`;
			},
		}),
		pages: collection({
			label: "Pages",
			path: "content/pages",
			slug: { from: "title" },
			id: {
				validation: [
					v.check((id) => {
						return !reservedPageIds.has(id);
					}, "This id is used by a route of the website."),
				],
			},
			sort: { field: "title", direction: "asc" },
			contentField: "content",
			fields: { title, image, summary, content },
			preview({ id }) {
				return `/${id}/`;
			},
		}),
		partners: collection({
			label: "Partners",
			path: "content/partners",
			slug: { from: "name" },
			fields: {
				name: fields.text({ label: "Name", validation: required }),
				kind: fields.select({
					label: "Kind",
					options: partnerKinds,
					defaultValue: "research-infrastructure",
				}),
				image,
				website: fields.url({ label: "Website" }),
			},
			/** Partners have no page of their own. */
			preview() {
				return "/partners/";
			},
		}),
		media: createMediaCollection(),
	},
	singletons: {
		indexPage: singleton({
			label: "Home page",
			path: "content/index-page",
			fields: {
				hero: fields.object({
					label: "Hero section",
					fields: {
						title,
						leadIn: fields.textarea({ label: "Lead in", validation: required }),
						images: fields.array(image, { label: "Images", validation: [v.minLength(1)] }),
					},
				}),
				main: fields.object({ label: "Main content", fields: { content } }),
				videos: fields.object({
					label: "Videos",
					fields: {
						layout: fields.select({
							label: "Layout",
							description: "Fluid fits as many videos per row as space allows.",
							options: videoGridLayouts,
							defaultValue: "fluid",
						}),
						items: fields.array(
							fields.object({
								label: "Video",
								fields: {
									id: fields.text({ label: "YouTube video ID", validation: required }),
									caption: fields.text({ label: "Caption", validation: required }),
								},
							}),
							{ label: "YouTube videos", validation: [v.minLength(1)] },
						),
					},
				}),
				latest: fields.blocks({
					label: "Latest events and news",
					blocks: {
						events: block({
							label: "Event",
							fields: { id: fields.reference({ label: "Event", collection: "events" }) },
						}),
						news: block({
							label: "News",
							fields: { id: fields.reference({ label: "News", collection: "news" }) },
						}),
						tweets: tweet,
					},
					validation: [minItems(3)],
				}),
			},
			preview() {
				return "/";
			},
		}),
		imprint: singleton({
			label: "Imprint",
			path: "content/imprint",
			fields: {
				privacyPolicy: fields.object({
					label: "Privacy policy",
					fields: {
						title,
						content: fields.richText({
							label: "Content",
							...text,
							validation: [v.check(hasRichTextContent, "Must not be empty.")],
						}),
					},
				}),
			},
		}),
		metadata: singleton({
			label: "Metadata",
			path: "content/metadata",
			fields: {
				title,
				description: fields.textarea({ label: "Description", validation: required }),
				twitter: fields.object({
					label: "Twitter",
					fields: {
						creator: fields.text({
							label: "Creator",
							validation: [v.startsWith("@", "Must start with '@'.")],
						}),
						site: fields.text({
							label: "Site",
							validation: [v.startsWith("@", "Must start with '@'.")],
						}),
					},
				}),
				manifest: fields.object({
					label: "Webmanifest",
					fields: {
						name: fields.text({ label: "Name", validation: required }),
						"short-name": fields.text({ label: "Short name", validation: required }),
						description: fields.textarea({ label: "Description", validation: required }),
					},
				}),
			},
		}),
		navigation: singleton({
			label: "Navigation",
			path: "content/navigation",
			fields: {
				links: fields.blocks({
					label: "Links",
					blocks: {
						link: navigationLink,
						page: navigationPage,
						separator: navigationSeparator,
						menu: block({
							label: "Menu",
							fields: {
								label: fields.text({ label: "Label", validation: required }),
								links: fields.blocks({
									label: "Links",
									blocks: {
										link: navigationLink,
										page: navigationPage,
										separator: navigationSeparator,
									},
									validation: [minItems(1)],
								}),
							},
						}),
					},
					validation: [minItems(1)],
				}),
			},
			preview() {
				return "/";
			},
		}),
		socialMedia: singleton({
			label: "Social media",
			path: "content/social-media",
			fields: {
				email: fields.email({ label: "Email" }),
				links: fields.array(
					fields.object({
						label: "Social media link",
						fields: {
							kind: fields.select({
								label: "Kind",
								options: socialMediaKinds,
								defaultValue: "youtube",
							}),
							href: fields.url({ label: "URL" }),
						},
					}),
					{ label: "Social media links", validation: [v.minLength(1)] },
				),
			},
			preview() {
				return "/";
			},
		}),
	},
});
