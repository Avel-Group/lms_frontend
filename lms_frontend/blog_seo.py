"""Blog article SEO, legacy blog URLs and sitemap clean-up for the CourseFlick public site.

The public site is a Vue SPA (see page_renderer.SPAPageRenderer), so every /blog/... URL used to be
served with the generic index.html head. This module supplies the per-article head tags, the
permanent redirect for old /blog/<category>/<post> addresses, and the canonical blog URLs for
sitemap.xml. Only published Blog Posts are ever exposed.
"""

import html
import re
from urllib.parse import quote

import frappe
from frappe.utils import get_url, strip_html_tags

ALT_FIELD = "custom_header_image_alt"
MAX_DESCRIPTION = 300
# Marker on every tag this module adds, so the SPA can find and remove them when it leaves an article.
MARKER = 'data-cf-blog="1"'


def canonical_path(name: str) -> str:
	return "/blog/" + quote(name, safe="")


def get_published_post(name: str) -> dict | None:
	"""Published Blog Post by name, or None. Never returns drafts."""
	if not name or "/" in name:
		return None
	fields = [
		"name",
		"title",
		"meta_title",
		"meta_description",
		"blog_intro",
		"meta_image",
		"published_on",
		"modified",
		"route",
	]
	if frappe.get_meta("Blog Post").has_field(ALT_FIELD):
		fields.append(ALT_FIELD)
	rows = frappe.get_all(
		"Blog Post", filters={"name": name, "published": 1}, fields=fields, limit=1, ignore_permissions=True
	)
	return rows[0] if rows else None


def find_post_for_legacy_path(path: str) -> str | None:
	"""Name of the published post that an old /blog/<category>/<post> path refers to, or None.

	Matches the stored route exactly (that is how the old posts were published), or a published
	post whose name is the last segment.
	"""
	parts = [p for p in (path or "").strip("/").split("/") if p]
	if len(parts) != 3 or parts[0] != "blog":
		return None
	route = "/".join(parts)
	by_route = frappe.get_all(
		"Blog Post", filters={"route": route, "published": 1}, pluck="name", limit=1, ignore_permissions=True
	)
	if by_route:
		return by_route[0]
	post = get_published_post(parts[2])
	return post.name if post else None


def clean_text(value: str | None) -> str:
	text = html.unescape(strip_html_tags(value or ""))
	# literal "\n" / "\t" sequences (escaped text pasted into a field) are whitespace, not words
	text = re.sub(r"\\[ntr]", " ", text)
	text = re.sub(r"\s+", " ", text).strip()
	if len(text) > MAX_DESCRIPTION:
		text = text[:MAX_DESCRIPTION].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"
	return text


def build_meta(post: dict) -> dict:
	"""Head values for one article: its own title, its approved summary, canonical URL and image."""
	title = clean_text(post.get("meta_title")) or clean_text(post.get("title"))
	description = clean_text(post.get("meta_description")) or clean_text(post.get("blog_intro"))
	image = post.get("meta_image") or ""
	return {
		"name": post.get("name"),
		"title": title,
		"description": description,
		"canonical": get_url(canonical_path(post.get("name"))),
		"image": get_url(image) if image else "",
		"image_alt": clean_text(post.get(ALT_FIELD)),
		"published_on": str(post.get("published_on") or ""),
	}


@frappe.whitelist(allow_guest=True)
def get_blog_meta(slug: str):
	"""Guest API used by the blog article page to set the same head tags on in-app navigation."""
	post = get_published_post(slug)
	return build_meta(post) if post else None


def _attr(value: str) -> str:
	return html.escape(value or "", quote=True)


def render_head_tags(meta: dict) -> str:
	tags = [f'<link rel="canonical" href="{_attr(meta["canonical"])}" {MARKER} />']
	og = [
		("og:type", "article"),
		("og:site_name", "CourseFlick"),
		("og:title", meta["title"]),
		("og:description", meta["description"]),
		("og:url", meta["canonical"]),
	]
	if meta["image"]:
		og.append(("og:image", meta["image"]))
		if meta["image_alt"]:
			og.append(("og:image:alt", meta["image_alt"]))
	if meta["published_on"]:
		og.append(("article:published_time", meta["published_on"]))
	tags += [f'<meta property="{k}" content="{_attr(v)}" {MARKER} />' for k, v in og if v]
	tw = [
		("twitter:card", "summary_large_image" if meta["image"] else "summary"),
		("twitter:title", meta["title"]),
		("twitter:description", meta["description"]),
	]
	if meta["image"]:
		tw.append(("twitter:image", meta["image"]))
		if meta["image_alt"]:
			tw.append(("twitter:image:alt", meta["image_alt"]))
	tags += [f'<meta name="{k}" content="{_attr(v)}" {MARKER} />' for k, v in tw if v]
	return "\n  ".join(tags)


_TITLE_RE = re.compile(r"<title>.*?</title>", re.S | re.I)
_DESC_RE = re.compile(r"<meta\s+name=\"description\"\s+content=\"[^\"]*\"\s*/?>", re.S | re.I)


def inject_article_head(content: str, meta: dict) -> str:
	"""Replace the generic <title>/description of index.html with the article's and add canonical/OG/Twitter tags."""
	content = _TITLE_RE.sub(
		lambda _m: f"<title>{html.escape(meta['title'], quote=False)}</title>", content, count=1
	)
	if meta["description"]:
		desc = f'<meta name="description" content="{_attr(meta["description"])}" />'
		content, n = _DESC_RE.subn(lambda _m: desc, content, count=1)
		if not n:
			content = content.replace("</head>", f"  {desc}\n</head>", 1)
	return content.replace("</head>", f"  {render_head_tags(meta)}\n</head>", 1)


def article_name_from_path(path: str) -> str | None:
	parts = [p for p in (path or "").strip("/").split("/") if p]
	if len(parts) == 2 and parts[0] == "blog":
		return parts[1]
	return None


def canonicalise_sitemap_links(links: list[dict]) -> list[dict]:
	"""Rewrite blog entries of Frappe's sitemap to canonical /blog/<post> URLs; drop blog category pages.

	The SPA serves articles only at /blog/<post>; Frappe lists Blog Post.route (old posts:
	/blog/<category>/<post>) and Blog Category pages (/blog/<category>, which the SPA cannot show).
	Every non-blog entry is passed through unchanged.
	"""
	from frappe.www.sitemap import get_public_pages_from_doctypes

	by_loc = {
		get_url(quote((route or "").encode("utf-8"))): data
		for route, data in get_public_pages_from_doctypes().items()
	}
	out, seen = [], set()
	for link in links:
		data = by_loc.get(link["loc"])
		if data and data.get("doctype") == "Blog Category":
			continue
		if data and data.get("doctype") == "Blog Post":
			link = dict(link, loc=get_url(canonical_path(data["name"])))
		if link["loc"] in seen:
			continue
		seen.add(link["loc"])
		out.append(link)
	return out
