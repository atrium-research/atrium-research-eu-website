import type { Reader } from "@acdh-oeaw/cms";
import { extractText } from "@acdh-oeaw/cms/search";

import { config } from "@/cms/config";
import { defaultLocale } from "@/config/i18n.config";
import { createI18n } from "@/lib/i18n";

const pathPrefixes = { blog: "/blog", events: "/events", news: "/news", pages: "" } as const;

type SearchableCollection = keyof typeof pathPrefixes;

/** What can be found with the search of the website. */
export async function loadDocuments(reader: Reader<typeof config>) {
	const documents = await Promise.all(
		(Object.keys(pathPrefixes) as Array<SearchableCollection>).map(async (type) => {
			const entries = await reader.list(type);

			return entries.map(({ id, data }) => {
				return {
					id: `${type}:${id}`,
					type,
					title: data.title,
					text: extractText(config.collections[type].fields, { ...data, title: undefined }),
					url: `${pathPrefixes[type]}/${id}/`,
				};
			});
		}),
	);

	const { t } = await createI18n(defaultLocale);

	/** The only page whose text is not in the cms. */
	const mailingList = {
		id: "route:mailing-list",
		type: "pages",
		title: t("MailingListPage.title"),
		text: t("MailingListPage.title"),
		url: "/mailing-list/",
	};

	return [...documents.flat(), mailingList];
}
