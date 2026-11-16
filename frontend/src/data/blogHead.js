// Per-article <head> tags for blog posts in the SPA.
// The server already puts these tags in the HTML of /blog/<post> (lms_frontend/blog_seo.py); this keeps
// them right when a visitor moves between pages inside the app, and puts the site defaults back afterwards.
// Values come from the guest API lms_frontend.blog_seo.get_blog_meta, so client and server never disagree.

// Must match frontend/index.html (checked by blogHead.test.js).
export const DEFAULT_TITLE = "CourseFlick – Learning That Clicks | Flexible Online Courses";
export const DEFAULT_DESCRIPTION =
	"Flexible, self-paced online courses from CourseFlick. Build knowledge, develop skills and earn your Certificate of Graduation. Learning That Clicks.";

const MARK = "data-cf-blog";

// [tagName, keyAttribute, key, valueAttribute, value] for every tag the article needs.
export function blogHeadTags(meta) {
	if (!meta) return [];
	const tags = [["link", "rel", "canonical", "href", meta.canonical]];
	const og = [
		["og:type", "article"],
		["og:site_name", "CourseFlick"],
		["og:title", meta.title],
		["og:description", meta.description],
		["og:url", meta.canonical],
	];
	if (meta.image) {
		og.push(["og:image", meta.image]);
		if (meta.image_alt) og.push(["og:image:alt", meta.image_alt]);
	}
	if (meta.published_on) og.push(["article:published_time", meta.published_on]);
	const tw = [
		["twitter:card", meta.image ? "summary_large_image" : "summary"],
		["twitter:title", meta.title],
		["twitter:description", meta.description],
	];
	if (meta.image) {
		tw.push(["twitter:image", meta.image]);
		if (meta.image_alt) tw.push(["twitter:image:alt", meta.image_alt]);
	}
	for (const [k, v] of og) if (v) tags.push(["meta", "property", k, "content", v]);
	for (const [k, v] of tw) if (v) tags.push(["meta", "name", k, "content", v]);
	return tags.filter((t) => t[4]);
}

// Alt text for the article's header image: the editor's description, or empty (decorative) when none is set.
// Never the article title: the title is the <h1> right above the image, so repeating it adds nothing for
// screen-reader users and does not describe the picture.
export function headerImageAlt(meta) {
	return (meta && typeof meta.image_alt === "string" && meta.image_alt.trim()) || "";
}

function setDescription(doc, value) {
	let el = doc.querySelector('meta[name="description"]');
	if (!el) {
		el = doc.createElement("meta");
		el.setAttribute("name", "description");
		doc.head.appendChild(el);
	}
	el.setAttribute("content", value);
}

export function clearBlogHead(doc = document) {
	for (const el of Array.from(doc.head.querySelectorAll(`[${MARK}]`))) el.remove();
	doc.title = DEFAULT_TITLE;
	setDescription(doc, DEFAULT_DESCRIPTION);
}

export function applyBlogHead(meta, doc = document) {
	for (const el of Array.from(doc.head.querySelectorAll(`[${MARK}]`))) el.remove();
	if (!meta) return;
	doc.title = meta.title || DEFAULT_TITLE;
	setDescription(doc, meta.description || DEFAULT_DESCRIPTION);
	for (const [tag, keyAttr, key, valAttr, val] of blogHeadTags(meta)) {
		const el = doc.createElement(tag);
		el.setAttribute(keyAttr, key);
		el.setAttribute(valAttr, val);
		el.setAttribute(MARK, "1");
		doc.head.appendChild(el);
	}
}
