import { warmExternalData } from "@/lib/external-data";
import { warmPages } from "@/lib/warm-pages";

export function GET(): Response {
	/**
	 * Called regularly by kubernetes, before the first visitor comes. The app is ready without this data, so this must not
	 * wait, or fail.
	 */
	warmExternalData();
	warmPages();

	return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
