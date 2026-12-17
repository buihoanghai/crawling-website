import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
async function serve(t, fn) {
	const s = http.createServer(fn);
	s.listen(0, "127.0.0.1");
	await once(s, "listening");
	t.after(() => s.close());
	return "http://127.0.0.1:" + s.address().port;
}
async function mcp(t, env) {
	const c = new Client({ name: "test", version: "1.0.0" });
	t.after(() => c.close());
	await c.connect(
		new StdioClientTransport({
			command: process.execPath,
			args: ["dist/cli.js", "mcp"],
			env,
		}),
	);
	return c;
}
const exec = promisify(execFile);

test("authenticated discovery via MCP and CLI", async (t) => {
	const token = "synthetic-secret";
	const origin = await serve(t, (r, s) => {
		if (r.headers.authorization !== "Bearer " + token) {
			s.writeHead(401);
			s.end();
			return;
		}
		s.setHeader("content-type", "text/html");
		s.end(
			r.url === "/"
				? '<a href="/?q=1">q</a><button id="next" onclick="location.hash=123">next</button><script>setTimeout(()=>document.body.insertAdjacentHTML("beforeend",\'<a href="/render#view">r</a>\'),10)</script>'
				: '<a href="/">root</a>',
		);
	});
	const env = {
		CRAWL_TOKEN: token,
		CRAWL_ORIGIN: origin,
		CRAWL_ALLOW_LOCAL: "1",
		CRAWL_CLICKS: '["#next"]',
	};
	const c = await mcp(t, env);
	assert.deepEqual(
		(await c.listTools()).tools.map((x) => x.name),
		["discover_urls"],
	);
	const call = (url, extra = {}) =>
		c.callTool({
			name: "discover_urls",
			arguments: { url, settleMs: 100, ...extra },
		});
	const result = await call(origin, { interactionMode: "isolated" });
	assert.equal(
		result.structuredContent?.complete,
		true,
		JSON.stringify(result),
	);
	assert.deepEqual(result.structuredContent.urls.map((x) => x.path).sort(), [
		"/",
		"/#123",
		"/?q=1",
		"/render#view",
	]);
	assert.ok(!JSON.stringify(result).includes(token));
	assert.equal((await call("https://example.test")).isError, true);
	assert.equal(
		(await call(origin, { maxPages: 1 })).structuredContent.complete,
		false,
	);
	const argv = [
		"dist/cli.js",
		"discover",
		origin,
		"--allow-local",
		"--settle-ms",
		"100",
	];
	const { stdout } = await exec(
		process.execPath,
		[...argv, "--token-env", "CRAWL_TOKEN"],
		{ env: { ...process.env, ...env } },
	);
	assert.equal(JSON.parse(stdout).discovered, 3);
	await assert.rejects(
		exec(process.execPath, argv),
		(e) => e.code === 2 && JSON.parse(e.stdout).urls[0].status === 401,
	);
});
