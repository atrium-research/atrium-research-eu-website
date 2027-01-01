import { warmExternalData } from "@/lib/external-data";

export const prerender = false;

export function GET(): Response {
	/**
	 * Called regularly by kubernetes, before the first visitor comes. The app is ready without this data, so this must not
	 * wait, or fail.
	 */
	warmExternalData();

	return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
