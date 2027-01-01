import { createCachedLoader } from "@/lib/create-cached-loader";
import { getSshOpenMarketplaceToolsServices, getSshOpenMarketplaceWorkflows } from "@/lib/sshoc";
import { getZenodoPublications } from "@/lib/zenodo";

export const getToolsServices = createCachedLoader({
	name: "tools and services from ssh open marketplace",
	load: getSshOpenMarketplaceToolsServices,
});

export const getWorkflows = createCachedLoader({
	name: "workflows from ssh open marketplace",
	load: getSshOpenMarketplaceWorkflows,
});

export const getPublications = createCachedLoader({
	name: "publications from zenodo",
	load: getZenodoPublications,
});

/** Does not wait, and does not fail. Does nothing while the data is fresh. */
export function warmExternalData(): void {
	void Promise.allSettled([getToolsServices(), getWorkflows(), getPublications()]);
}
