import { createUrl, createUrlSearchParams, request } from "@acdh-oeaw/lib";

import { env } from "@/config/env.config";

const timeout = 50_000;

type IsoDateString = string;

type ItemCategory =
	| "dataset"
	| "publication"
	| "tool-or-service"
	| "training-material"
	| "workflow";

interface ItemSearchResponse {
	hits: number;
	count: number;
	page: number;
	perpage: number;
	pages: number;
	order: Array<"label" | "score">;
	items: Array<{
		id: number;
		persistentId: string;
		category: ItemCategory;
		label: string;
		lastInfoUpdate: IsoDateString;
		description: string;
		contributors: Array<unknown>;
		properties: Array<unknown>;
		status: string;
		owner: string;
	}>;
	categories: {
		"tool-or-service": {
			count: number;
			checked: boolean;
			label: "Tools & Services";
		};
		"training-material": {
			count: number;
			checked: boolean;
			label: "Training Materials";
		};
		publication: {
			count: number;
			checked: boolean;
			label: "Publications";
		};
		dataset: {
			count: number;
			checked: boolean;
			label: "Datasets";
		};
		workflow: {
			count: number;
			checked: boolean;
			label: "Workflows";
		};
		step: {
			count: number;
			checked: boolean;
			label: "Steps";
		};
	};
	facets: {
		activity: Record<string, { count: number; checked: boolean }>;
		source: Record<string, { count: number; checked: boolean }>;
		keyword: Record<string, { count: number; checked: boolean }>;
		language: Record<string, { count: number; checked: boolean }>;
	};
}

/** Responses are more than ten times larger than what is displayed, which is all that is kept in memory. */
function pickDisplayedFields(item: ItemSearchResponse["items"][number]) {
	const { category, description, label, persistentId } = item;
	return { category, description, label, persistentId };
}

export async function getSshOpenMarketplaceToolsServices() {
	const url = createUrl({
		baseUrl: env.PUBLIC_SSHOC_API_BASE_URL,
		pathname: "/api/item-search",
		searchParams: createUrlSearchParams({
			categories: ["tool-or-service"],
			"f.keyword": "ATRIUM catalogue",
			order: "label",
			perpage: 100,
		}),
	});

	const data = (await request(url, { responseType: "json", timeout })) as ItemSearchResponse;

	return { items: data.items.map(pickDisplayedFields), total: data.hits };
}

export async function getSshOpenMarketplaceWorkflows() {
	const url = createUrl({
		baseUrl: env.PUBLIC_SSHOC_API_BASE_URL,
		pathname: "/api/item-search",
		searchParams: createUrlSearchParams({
			categories: ["workflow"],
			"f.keyword": "ATRIUM catalogue",
			order: "label",
			perpage: 100,
		}),
	});

	const data = (await request(url, { responseType: "json", timeout })) as ItemSearchResponse;

	return { items: data.items.map(pickDisplayedFields), total: data.hits };
}

export function createSshOpenMarketplaceItemUrl(category: ItemCategory, persistentId: string): URL {
	const url = createUrl({
		baseUrl: env.PUBLIC_SSHOC_BASE_URL,
		pathname: `/${category}/${persistentId}`,
	});

	return url;
}
