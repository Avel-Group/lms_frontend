// Run with: node --test src/data/blogHead.test.js (Node 18+, no dependencies)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	DEFAULT_TITLE,
	DEFAULT_DESCRIPTION,
	blogHeadTags,
	headerImageAlt,
	applyBlogHead,
	clearBlogHead,
} from "./blogHead.js";

const META = {
	name: "faa-private-pilot-ground-school-what-you-study-and-how-to-prepare",
	title: "FAA Private Pilot Ground School: What You Study and How to Prepare",
	description: "What FAA private pilot ground school covers.",
	canonical: "https://www.courseflick.com/blog/faa-private-pilot-ground-school-what-you-study-and-how-to-prepare",
	image: "https://www.courseflick.com/files/private-pilot-ground-school-study-notes.jpg",
	image_alt: "",
	published_on: "2026-11-16",
};

// Minimal stand-in for document/head, enough for applyBlogHead/clearBlogHead.
function fakeDocument(description = "x") {
	const head = { children: [] };
	const make = (tag) => {
		const el = { tag, attrs: {} };
		el.setAttribute = (k, v) => (el.attrs[k] = String(v));
		el.getAttribute = (k) => el.attrs[k];
		el.remove = () => (head.children = head.children.filter((c) => c !== el));
		return el;
	};
	head.appendChild = (el) => head.children.push(el);
	head.querySelectorAll = (sel) => (sel === "[data-cf-blog]" ? head.children.filter((c) => c.attrs["data-cf-blog"]) : []);
	const desc = make("meta");
	desc.setAttribute("name", "description");
	desc.setAttribute("content", description);
	head.appendChild(desc);
	return {
		title: "",
		head,
		createElement: make,
		querySelector: (sel) =>
			sel === 'meta[name="description"]' ? head.children.find((c) => c.tag === "meta" && c.attrs.name === "description") : null,
	};
}

test("defaults match the site index.html", () => {
	const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8").replace(/\s+/g, " ");
	assert.ok(html.includes(`<title>${DEFAULT_TITLE}</title>`));
	assert.ok(html.includes(`content="${DEFAULT_DESCRIPTION}"`));
});

test("article tags: canonical, Open Graph and Twitter use the article's own values", () => {
	const tags = blogHeadTags(META);
	const get = (k) => tags.find((t) => t[2] === k)?.[4];
	assert.equal(get("canonical"), META.canonical);
	assert.equal(get("og:title"), META.title);
	assert.equal(get("og:description"), META.description);
	assert.equal(get("og:url"), META.canonical);
	assert.equal(get("og:image"), META.image);
	assert.equal(get("twitter:card"), "summary_large_image");
	assert.equal(get("twitter:title"), META.title);
	assert.equal(get("og:image:alt"), undefined, "no alt tag when no alt text was written");
	assert.deepEqual(blogHeadTags(null), []);
});

test("header image alt is the written description, never the title", () => {
	assert.equal(headerImageAlt(META), "");
	assert.equal(headerImageAlt({ ...META, image_alt: "  Open notebook with a sectional chart " }), "Open notebook with a sectional chart");
	assert.equal(headerImageAlt(null), "");
	assert.notEqual(headerImageAlt(META), META.title);
	const withAlt = blogHeadTags({ ...META, image_alt: "Study notes" });
	assert.ok(withAlt.some((t) => t[2] === "og:image:alt" && t[4] === "Study notes"));
});

test("apply sets the article head and clear restores the site defaults", () => {
	const doc = fakeDocument(DEFAULT_DESCRIPTION);
	applyBlogHead(META, doc);
	assert.equal(doc.title, META.title);
	assert.equal(doc.querySelector('meta[name="description"]').getAttribute("content"), META.description);
	const marked = doc.head.querySelectorAll("[data-cf-blog]");
	assert.ok(marked.some((e) => e.attrs.rel === "canonical" && e.attrs.href === META.canonical));
	applyBlogHead(META, doc); // applying twice must not duplicate tags
	assert.equal(doc.head.querySelectorAll("[data-cf-blog]").length, marked.length);
	clearBlogHead(doc);
	assert.equal(doc.title, DEFAULT_TITLE);
	assert.equal(doc.querySelector('meta[name="description"]').getAttribute("content"), DEFAULT_DESCRIPTION);
	assert.equal(doc.head.querySelectorAll("[data-cf-blog]").length, 0);
});
