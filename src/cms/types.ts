import type { CollectionEntry } from "@acdh-oeaw/cms";
import type { CollectionName } from "@acdh-oeaw/cms/schema";

import type { config } from "@/cms/config";

type Config = typeof config;

export type Entry<TName extends CollectionName<Config>> = CollectionEntry<Config, TName>;
