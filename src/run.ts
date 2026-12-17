import { z } from "zod";
import { session, validate, type Access } from "./browser.js";
import { discover } from "./discovery.js";
export const input = z.strictObject({
	url: z.string().max(4096),
	seeds: z.array(z.string().max(4096)).max(500).optional(),
	sitemap: z.string().max(4096).optional(),
	interactionMode: z.enum(["links-only", "isolated"]).default("links-only"),
	maxDepth: z.int().min(0).max(50).optional(),
	maxPages: z.int().min(1).max(5000).optional(),
	concurrency: z.int().min(1).max(8).optional(),
	settleMs: z.int().min(0).max(5000).optional(),
	timeoutMs: z.int().min(100).max(60000).optional(),
	maxDurationMs: z.int().min(100).max(900000).optional(),
	includeHash: z.boolean().optional(),
	includeQuery: z.boolean().optional(),
});
export const clicks = z.array(z.string().min(1).max(250)).min(1).max(20);
export async function run(raw: unknown, a: Access, signal?: AbortSignal) {
	const options = input.parse(raw);
	validate(a, options.url);
	if (options.sitemap) validate(a, new URL(options.sitemap, options.url).href);
	const access = {
		...a,
		clicks:
			options.interactionMode === "isolated"
				? clicks.parse(a.clicks)
				: undefined,
	};
	const b = await session(access);
	const stop = () => void b.close();
	const timer = setTimeout(stop, options.maxDurationMs ?? 180000);
	signal?.addEventListener("abort", stop, { once: true });
	try {
		const result = await discover(options, b.open, signal, access);
		if (
			!result.urls.length ||
			(a.token && JSON.stringify(result).includes(a.token))
		)
			throw Error("INVALID_RESULT");
		return result;
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", stop);
		await b.close();
	}
}
