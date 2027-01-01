import { eventTags } from "@/cms/options";

export const tags = [{ label: "All", value: "all" }, ...eventTags] as const;
