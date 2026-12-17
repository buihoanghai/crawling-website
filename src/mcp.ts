import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { originOf, secret } from "./browser.js";
import { input, run } from "./run.js";
import { z } from "zod";
export async function serve() {
	const server = new McpServer({ name: "crawling-website", version: "2.0.0" });
	server.registerTool(
		"discover_urls",
		{
			description:
				"Discover rendered relative URLs on the configured origin. Check complete and errors. Isolated clicks require an operator profile.",
			inputSchema: input,
			outputSchema: z.object({
				schemaVersion: z.literal(1),
				complete: z.boolean(),
				discovered: z.number(),
				urls: z.array(
					z.object({
						path: z.string(),
						depth: z.number(),
						status: z.number().nullable(),
						finalPath: z.string().optional(),
						error: z.string().optional(),
					}),
				),
				errors: z.array(z.string()),
			}),
		},
		async (options, extra) => {
			try {
				const env = process.env;
				const result = await run(
					options,
					{
						origin: originOf(env.CRAWL_ORIGIN ?? ""),
						local: env.CRAWL_ALLOW_LOCAL === "1",
						token: "CRAWL_TOKEN" in env ? secret("CRAWL_TOKEN") : undefined,
						clicks: env.CRAWL_CLICKS ? JSON.parse(env.CRAWL_CLICKS) : undefined,
					},
					extra.signal,
				);
				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								complete: result.complete,
								discovered: result.discovered,
								errors: result.errors,
							}),
						},
					],
					structuredContent: result,
				};
			} catch {
				return {
					isError: true,
					content: [{ type: "text", text: "Discovery refused or unavailable" }],
				};
			}
		},
	);
	await server.connect(new StdioServerTransport());
}
