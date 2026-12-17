import { parseArgs } from "node:util";
import { readFileSync, writeFileSync } from "node:fs";
import { originOf, secret } from "./browser.js";
import { run } from "./run.js";
export async function main() {
	const [command, ...args] = process.argv.slice(2);
	if (command === "--help" || !command)
		return console.log(
			"crawl install-browser | discover URL [--output FILE] [--token-env NAME | --token-stdin] [--allow-local] [--max-pages N] [--max-depth N] [--seed PATH] [--sitemap PATH] [--isolated --click-config FILE] | mcp",
		);
	if (command === "mcp" && !args.length)
		return (await import("./mcp.js")).serve();
	if (command !== "discover") throw Error();
	const str = { type: "string" } as const,
		bool = { type: "boolean" } as const;
	const { values: v, positionals: p } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			"token-env": str,
			"token-stdin": bool,
			"allow-local": bool,
			output: str,
			seed: { ...str, multiple: true },
			sitemap: str,
			isolated: bool,
			"click-config": str,
			"max-pages": str,
			"max-depth": str,
			concurrency: str,
			"settle-ms": str,
			"timeout-ms": str,
			"max-duration-ms": str,
			"no-hash": bool,
			"no-query": bool,
		},
	});
	if (
		p.length !== 1 ||
		(v["token-stdin"] && v["token-env"]) ||
		!!v.isolated !== !!v["click-config"]
	)
		throw Error();
	const n = (s?: string) => (s === undefined ? undefined : Number(s));
	const data = await run(
		{
			url: p[0],
			interactionMode: v.isolated ? "isolated" : "links-only",
			seeds: v.seed,
			sitemap: v.sitemap,
			includeHash: !v["no-hash"],
			includeQuery: !v["no-query"],
			maxPages: n(v["max-pages"]),
			maxDepth: n(v["max-depth"]),
			concurrency: n(v.concurrency),
			settleMs: n(v["settle-ms"]),
			timeoutMs: n(v["timeout-ms"]),
			maxDurationMs: n(v["max-duration-ms"]),
		},
		{
			origin: originOf(p[0]),
			local: v["allow-local"],
			token: secret(v["token-stdin"] ? "-" : v["token-env"]),
			clicks: v["click-config"]
				? JSON.parse(readFileSync(v["click-config"], "utf8"))
				: undefined,
		},
	);
	const json = JSON.stringify(data);
	if (v.output)
		writeFileSync(v.output, json + "\n", { mode: 0o600, flag: "wx" });
	else console.log(json);
	if (!data.complete) process.exitCode = 2;
}
