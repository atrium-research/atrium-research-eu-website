import { warmExternalData } from "@/lib/external-data";
import { warmContent } from "@/lib/warm-content";

export function GET(): Response {
	/**
	 * Called regularly by kubernetes, before the first visitor comes. The app is ready without this data, so this must not
	 * wait, or fail.
	 */
	warmContent();
	warmExternalData();

	return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
