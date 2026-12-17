import { SaxesParser } from "saxes";
export function sitemapUrls(xml: string) {
	if (xml.length > 2_000_000) throw Error("SITEMAP_SIZE");
	const parser = new SaxesParser({ xmlns: true });
	const urls: string[] = [];
	let inside = false;
	let value = "";
	let ok = false;
	parser.on("doctype", () => {
		throw Error("DOCTYPE");
	});
	parser.on("opentag", (node) => {
		if (node.local === "urlset") ok = true;
		if (node.local === "loc") {
			inside = true;
			value = "";
		}
	});
	parser.on("text", (v) => {
		if (inside) value += v;
	});
	parser.on("cdata", (v) => {
		if (inside) value += v;
	});
	parser.on("closetag", (node) => {
		if (node.local === "loc") {
			inside = false;
			urls.push(value.trim());
		}
	});
	parser.write(xml).close();
	if (!ok) throw Error("SITEMAP_FORMAT");
	return urls;
}
