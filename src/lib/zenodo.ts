import { createUrl, createUrlSearchParams } from "@acdh-oeaw/lib";

import { env } from "@/config/env.config";

const timeout = 30_000;

interface ZenodoResponse {
	hits: {
		hits: Array<{
			created: string;
			modified: string;
			id: number;
			conceptrecid: string;
			doi: string;
			conceptdoi: string;
			doi_url: string;
			metadata: {
				title: string;
				doi: string;
				publication_date: Date;
				description: string;
				access_right: unknown;
				creators: Array<{
					name: string;
					affiliation: null | string;
					type?: string;
					orcid?: string;
				}>;
				contributors?: Array<{
					name: string;
					affiliation: null | string;
					type?: string;
					orcid?: string;
				}>;
				keywords?: Array<string>;
				language?: string;
				resource_type: unknown;
				license: unknown;
				grants?: Array<unknown>;
				communities: Array<unknown>;
				relations: unknown;
				dates?: Array<unknown>;
				version?: string;
				meeting?: unknown;
				custom?: unknown;
				related_identifiers?: Array<{
					identifier: string;
					relation: string;
					resource_type: string;
					scheme: string;
				}>;
			};
			title: string;
			links: unknown;
			updated: string;
			recid: string;
			revision: number;
			files: Array<{
				id: string;
				key: string;
				size: number;
				checksum: string;
				links: { self: string };
			}>;
			swh: unknown;
			owners: Array<{ id: string }>;
			status: string;
			stats: {
				downloads: number;
				unique_downloads: number;
				views: number;
				unique_views: number;
				version_downloads: number;
				version_unique_downloads: number;
				version_unique_views: number;
				version_views: number;
			};
			state: string;
			submitted: boolean;
		}>;
		total: number;
	};
	aggregations: unknown;
	links: { self: string };
}

type ZenodoPublication = ZenodoResponse["hits"]["hits"][number];

export async function getZenodoPublications() {
	const apiToken = env.ZENODO_API_ACCESS_TOKEN;

	const publications: Array<ZenodoPublication> = [];

	let page = 1;
	let response: ZenodoResponse;

	do {
		const url = createUrl({
			baseUrl: "https://zenodo.org",
			pathname: "/api/records",
			searchParams: createUrlSearchParams({
				communities: "atrium-research",
				size: apiToken ? 100 : 25,
				sort: "newest",
				page,
			}),
		});

		/** Zenodo blocks the default node.js user agent. */
		const headers: { Accept: string; "User-Agent": string; Authorization?: string } = {
			Accept: "application/json",
			"User-Agent": "atrium-research-eu-website",
		};

		if (apiToken != null) {
			headers.Authorization = `Bearer ${apiToken}`;
		}

		response = await fetch(url, {
			headers,
			signal: AbortSignal.timeout(timeout),
		}).then((response) => {
			if (!response.ok) {
				throw new Error(
					`Failed to fetch publications from zenodo: [${String(response.status)}] ${response.statusText}`,
				);
			}
			return response.json() as Promise<ZenodoResponse>;
		});

		if (response.hits.hits.length === 0) {
			break;
		}

		publications.push(...response.hits.hits);

		page += 1;
	} while (publications.length < response.hits.total);

	/** Only what is displayed is kept in memory. */
	return publications.map(({ doi, doi_url, metadata }) => {
		const { title, description, creators, contributors } = metadata;
		return { doi, doi_url, metadata: { title, description, creators, contributors } };
	});
}
