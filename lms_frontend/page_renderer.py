"""Custom page renderer for LMS Frontend SPA.

Intercepts routes that should be handled by the Vue SPA
before Frappe's built-in renderers (e.g., Blog Post) can claim them.
"""

import os

import frappe
from frappe.website.page_renderers.base_renderer import BaseRenderer
from frappe.website.utils import build_response

from lms_frontend import blog_seo


def _request_path(fallback):
	request = getattr(frappe.local, "request", None)
	return (request.path if request else fallback or "").strip("/")


# Routes that the Vue SPA handles - these must be intercepted before
# Frappe's built-in handlers (Blog Post DocType, etc.) can claim them.
SPA_ROUTES = {
	"blog",
	"signup",
	"forgot-password",
	"courses",
	"courses-static",
	"about",
	"contact",
	"v2",
	"v3",
	"v4",
	"v5",
	"portal",
	"privacy",
	"terms",
	"instructions",
	"login",
}


class SPAPageRenderer(BaseRenderer):
	"""Renders the Vue SPA for routes that conflict with Frappe's built-in handlers."""

	def can_render(self):
		# Use the actual request path, not the resolved endpoint
		# because Frappe's path resolver may resolve /blog/my-slug to "Blog Post"
		request_path = getattr(frappe.local, "request", None)
		if request_path:
			path = request_path.path.strip("/")
		else:
			path = self.path.strip("/")

		if not path:
			return False

		# Get the first segment of the path
		first_segment = path.split("/")[0]
		return first_segment in SPA_ROUTES

	def render(self):
		"""Serve the Vue SPA HTML with CSRF token injected."""
		try:
			current_dir = os.path.dirname(os.path.abspath(__file__))
			html_path = os.path.normpath(os.path.join(current_dir, "public/frontend/index.html"))

			if not os.path.exists(html_path):
				frappe.throw(f"Frontend build not found at {html_path}")

			with open(html_path, "r") as f:
				content = f.read()

			# Rewrite image paths in the HTML template
			content = content.replace('src="/images/', 'src="/assets/lms_frontend/frontend/images/')
			content = content.replace('href="/images/', 'href="/assets/lms_frontend/frontend/images/')

			# Blog articles get their own title, description, canonical and social tags
			article = blog_seo.article_name_from_path(_request_path(self.path))
			post = blog_seo.get_published_post(article) if article else None
			if post:
				content = blog_seo.inject_article_head(content, blog_seo.build_meta(post))

			# Inject CSRF Token
			from frappe.sessions import get_csrf_token

			csrf_token = get_csrf_token()
			script = f'<script>window.csrf_token = "{csrf_token}";</script>'
			if "</head>" in content:
				content = content.replace("</head>", f"{script}</head>")
			else:
				content = content + script

			return self.build_response(content, headers={"Content-Type": "text/html"})

		except Exception as e:
			frappe.log_error(f"SPAPageRenderer error: {str(e)}")
			raise


class BlogLegacyRedirectRenderer(BaseRenderer):
	"""301 from an old /blog/<category>/<post> address to the canonical /blog/<post>.

	Only for published posts; any other three-part /blog path falls through to the SPA unchanged.
	"""

	def can_render(self):
		self.target = blog_seo.find_post_for_legacy_path(_request_path(self.path))
		return bool(self.target)

	def render(self):
		location = blog_seo.canonical_path(self.target)
		query = frappe.local.request.query_string if getattr(frappe.local, "request", None) else b""
		if query:
			location += "?" + query.decode("utf-8", "ignore")
		return build_response(
			self.path,
			"",
			301,
			{"Location": location, "Cache-Control": "public, max-age=3600"},
		)


class BlogSitemapRenderer(BaseRenderer):
	"""sitemap.xml as Frappe builds it, with blog entries made canonical (see blog_seo.canonicalise_sitemap_links)."""

	def can_render(self):
		return _request_path(self.path) == "sitemap.xml"

	def render(self):
		from frappe.www.sitemap import get_context

		context = frappe._dict()
		links = blog_seo.canonicalise_sitemap_links(get_context(context)["links"])
		xml = frappe.render_template("frappe/www/sitemap.xml", {"links": links})
		return build_response("sitemap.xml", xml, 200, {"Content-Type": "application/xml; charset=utf-8"})
