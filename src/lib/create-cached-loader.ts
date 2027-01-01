import { log } from "@acdh-oeaw/lib";

interface CachedLoaderOptions<T> {
	/** Used in log messages. */
	name: string;
	load: () => Promise<T>;
	/** How long data is fresh, in milliseconds. */
	maxAge?: number;
	/** How long to wait after a failed request before trying again, in milliseconds. */
	retryDelay?: number;
}

/**
 * Keeps data from slow external services in memory. Only the first call waits for the service: later ones get what is
 * there, and data which is not fresh anymore is updated in the background. When the service fails, the previous data stays.
 *
 * Rejects only when there is no data at all. After a failed request, this happens without waiting, until a later request,
 * which is sent in the background after `retryDelay`, succeeds.
 */
export function createCachedLoader<T>(options: CachedLoaderOptions<T>): () => Promise<T> {
	const { name, load, maxAge = 60 * 60 * 1000, retryDelay = 60 * 1000 } = options;

	let cached: { data: T } | undefined;
	let failure: { error: unknown } | undefined;
	let pending: Promise<T> | undefined;
	let nextUpdateAt = 0;

	async function update(): Promise<T> {
		try {
			const data = await load();
			cached = { data };
			failure = undefined;
			nextUpdateAt = Date.now() + maxAge;
			return data;
		} catch (error) {
			log.error(`Failed to load ${name}.`, error);
			failure = { error };
			nextUpdateAt = Date.now() + retryDelay;
			throw error;
		} finally {
			pending = undefined;
		}
	}

	return async function get(): Promise<T> {
		if (Date.now() >= nextUpdateAt) {
			pending ??= update();
		}

		if (cached != null) {
			pending?.catch(() => {
				/** Already logged, and the previous data is still there. */
			});
			return cached.data;
		}

		if (failure != null) {
			pending?.catch(() => {
				/** Already logged, and visitors should not wait for a service which was down before. */
			});
			throw failure.error;
		}

		pending ??= update();

		return pending;
	};
}
