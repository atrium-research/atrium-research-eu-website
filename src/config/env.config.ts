import { log } from "@acdh-oeaw/lib";
import { createEnv, ValidationError } from "@acdh-oeaw/validate-env/astro";
import * as v from "valibot";

/**
 * Public variables are inlined at build time by `astro.config.ts`, and private variables are read from
 * `process.env` at runtime.
 *
 * Do not use the env object which `vite` provides on `import.meta` in this file: `astro` inlines the
 * values of private variables as well, and even mentioning it in a comment is enough to trigger that.
 */
function getEnvironment(): Record<string, unknown> {
	/** Scripts and e2e tests don't run in `vite`, so public variables are not inlined. */
	const publicEnv = typeof __PUBLIC_ENV__ === "undefined" ? {} : __PUBLIC_ENV__;
	const isServer = typeof document === "undefined";

	// oxlint-disable-next-line no-restricted-properties
	return isServer ? { ...process.env, ...publicEnv } : { ...publicEnv };
}

const environment = getEnvironment();

function parse<TSchema extends v.GenericSchema>(
	schema: TSchema,
	input: Record<string, unknown>,
): v.InferOutput<TSchema> {
	const result = v.safeParse(schema, input);

	if (!result.success) {
		const message = "Invalid environment variables";

		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		log.error(`${message}:`, v.flatten<any>(result.issues).nested);

		const validationError = new ValidationError(message);
		delete validationError.stack;

		throw validationError;
	}

	return result.output;
}

export const env = createEnv({
	environment,
	schemas: {
		system(input) {
			const Schema = v.object({
				NODE_ENV: v.optional(v.picklist(["development", "production", "test"]), "production"),
			});
			return parse(Schema, input);
		},
		private(input) {
			const Schema = v.object({
				BASEROW_API_BASE_URL: v.optional(v.pipe(v.string(), v.url())),
				BASEROW_API_KEY: v.optional(v.pipe(v.string(), v.nonEmpty())),
				BASEROW_TABLE_ID: v.optional(
					v.pipe(v.string(), v.transform(Number), v.number(), v.integer(), v.minValue(1)),
				),
				CMS_GITHUB_APP_ID: v.optional(v.pipe(v.string(), v.nonEmpty())),
				CMS_GITHUB_APP_INSTALLATION_ID: v.optional(v.pipe(v.string(), v.nonEmpty())),
				CMS_GITHUB_APP_PRIVATE_KEY: v.optional(v.pipe(v.string(), v.nonEmpty())),
				CMS_GITHUB_BRANCH: v.optional(v.pipe(v.string(), v.nonEmpty())),
				CMS_GITHUB_CLIENT_ID: v.optional(v.pipe(v.string(), v.nonEmpty())),
				CMS_GITHUB_CLIENT_SECRET: v.optional(v.pipe(v.string(), v.nonEmpty())),
				CMS_GITHUB_REPOSITORY: v.optional(v.pipe(v.string(), v.regex(/^[^/]+\/[^/]+$/))),
				CMS_GITHUB_WEBHOOK_SECRET: v.optional(v.pipe(v.string(), v.minLength(32))),
				CMS_SESSION_SECRET: v.optional(v.pipe(v.string(), v.minLength(32))),
				CMS_STORAGE: v.optional(v.picklist(["filesystem", "github"]), "filesystem"),
				ZENODO_API_ACCESS_TOKEN: v.optional(v.pipe(v.string(), v.nonEmpty())),
			});
			return parse(Schema, input);
		},
		public(input) {
			const Schema = v.object({
				PUBLIC_APP_BASE_PATH: v.optional(v.pipe(v.string(), v.nonEmpty())),
				PUBLIC_APP_BASE_URL: v.pipe(v.string(), v.url()),
				PUBLIC_BOTS: v.optional(v.picklist(["disabled", "enabled"]), "disabled"),
				PUBLIC_GOOGLE_SITE_VERIFICATION: v.optional(v.string()),
				PUBLIC_MATOMO_BASE_URL: v.optional(v.pipe(v.string(), v.url())),
				PUBLIC_MATOMO_ID: v.optional(
					v.pipe(v.string(), v.transform(Number), v.number(), v.integer(), v.minValue(1)),
				),
				PUBLIC_REDMINE_ID: v.pipe(
					v.string(),
					v.transform(Number),
					v.number(),
					v.integer(),
					v.minValue(1),
				),
				PUBLIC_SSHOC_API_BASE_URL: v.pipe(v.string(), v.url()),
				PUBLIC_SSHOC_BASE_URL: v.pipe(v.string(), v.url()),
			});
			return parse(Schema, input);
		},
	},
	validation: v.parse(
		v.optional(v.picklist(["disabled", "enabled", "public"]), "enabled"),
		environment.ENV_VALIDATION,
	),
});
