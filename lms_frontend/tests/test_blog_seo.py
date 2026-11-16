# Run: bench --site <site> run-tests --module lms_frontend.tests.test_blog_seo
import frappe
from frappe.tests.utils import FrappeTestCase
from werkzeug.test import EnvironBuilder
from werkzeug.wrappers import Request

from lms_frontend import blog_seo
from lms_frontend.page_renderer import BlogLegacyRedirectRenderer, BlogSitemapRenderer, SPAPageRenderer

CAT = "cf-test-category"
NEW = "cf-test-new-style-post"
OLD = "cf-test-old-style-post"
DRAFT = "cf-test-unpublished-post"


def _request(path, query=""):
	frappe.local.request = Request(EnvironBuilder(path=path, query_string=query).get_environ())


class TestBlogSeo(FrappeTestCase):
	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		from lms_frontend.patches.add_blog_header_image_alt import execute

		execute()
		if not frappe.db.exists("Blog Category", CAT):
			frappe.get_doc(
				{"doctype": "Blog Category", "name": CAT, "title": "CF Test Category", "published": 1}
			).insert(set_name=CAT)
		if not frappe.db.exists("Blogger", "cf-test-blogger"):
			frappe.get_doc(
				{"doctype": "Blogger", "short_name": "cf-test-blogger", "full_name": "CF Test"}
			).insert()
		for name, route, published in (
			(NEW, f"blog/{NEW}", 1),
			(OLD, f"blog/{CAT}/{OLD}", 1),
			(DRAFT, f"blog/{CAT}/{DRAFT}", 0),
		):
			if not frappe.db.exists("Blog Post", name):
				doc = frappe.get_doc(
					{
						"doctype": "Blog Post",
						"title": f"Title of {name} & <friends>",
						"blog_category": CAT,
						"blogger": "cf-test-blogger",
						"published": published,
						"published_on": "2026-11-16",
						"content_type": "Rich Text",
						"content": '<ol><li data-list="bullet">One</li></ol>',
						"blog_intro": f'Summary of {name} with "quotes"\n  and  spaces.',
						"meta_image": "/files/cf-test.jpg",
					}
				)
				doc.insert(set_name=name, ignore_permissions=True)
			frappe.db.set_value("Blog Post", name, {"route": route, "published": published})
		frappe.cache.delete_value("website_pages")
		frappe.clear_cache()

	def tearDown(self):
		frappe.local.request = None

	def test_alt_field_added_once_and_empty(self):
		self.assertTrue(frappe.get_meta("Blog Post").has_field("custom_header_image_alt"))
		from lms_frontend.patches.add_blog_header_image_alt import execute

		execute()  # idempotent
		self.assertEqual(
			frappe.db.count("Custom Field", {"dt": "Blog Post", "fieldname": "custom_header_image_alt"}), 1
		)
		self.assertFalse(frappe.db.get_value("Blog Post", NEW, "custom_header_image_alt"))

	def test_meta_uses_article_title_summary_and_canonical(self):
		meta = blog_seo.build_meta(blog_seo.get_published_post(OLD))
		self.assertEqual(meta["title"], f"Title of {OLD} & <friends>")
		self.assertEqual(meta["description"], f'Summary of {OLD} with "quotes" and spaces.')
		self.assertTrue(meta["canonical"].endswith(f"/blog/{OLD}"))
		self.assertTrue(meta["image"].endswith("/files/cf-test.jpg"))
		self.assertEqual(meta["image_alt"], "")

	def test_clean_text(self):
		self.assertEqual(blog_seo.clean_text("<p>A &amp; B</p>\\n  next\n line"), "A & B next line")
		self.assertEqual(blog_seo.clean_text(None), "")
		long = blog_seo.clean_text("word " * 200)
		self.assertLessEqual(len(long), blog_seo.MAX_DESCRIPTION + 1)
		self.assertTrue(long.endswith("…"))

	def test_meta_title_and_description_fields_override(self):
		frappe.db.set_value(
			"Blog Post", NEW, {"meta_title": "SEO title", "meta_description": "SEO description"}
		)
		try:
			meta = blog_seo.get_blog_meta(NEW)
			self.assertEqual((meta["title"], meta["description"]), ("SEO title", "SEO description"))
		finally:
			frappe.db.set_value("Blog Post", NEW, {"meta_title": None, "meta_description": None})

	def test_unpublished_never_exposed(self):
		self.assertIsNone(blog_seo.get_blog_meta(DRAFT))
		self.assertIsNone(blog_seo.find_post_for_legacy_path(f"blog/{CAT}/{DRAFT}"))
		_request(f"/blog/{DRAFT}")
		html = SPAPageRenderer(f"blog/{DRAFT}").render().get_data(as_text=True)
		self.assertNotIn("data-cf-blog", html)

	def test_article_html_head(self):
		_request(f"/blog/{NEW}")
		html = SPAPageRenderer(f"blog/{NEW}").render().get_data(as_text=True)
		self.assertIn(f"<title>Title of {NEW} &amp; &lt;friends&gt;</title>", html)
		self.assertEqual(html.count("<title>"), 1)
		self.assertEqual(html.count('name="description"'), 1)
		self.assertIn(
			f'<meta name="description" content="Summary of {NEW} with &quot;quotes&quot; and spaces." />',
			html,
		)
		self.assertIn(
			f'<link rel="canonical" href="{frappe.utils.get_url("/blog/" + NEW)}" data-cf-blog="1" />', html
		)
		for tag in (
			'property="og:title"',
			'property="og:description"',
			'property="og:url"',
			'property="og:image"',
			'name="twitter:card" content="summary_large_image"',
			'name="twitter:title"',
		):
			self.assertIn(tag, html)
		self.assertNotIn("og:image:alt", html)
		self.assertIn("window.csrf_token", html)

	def test_alt_text_reaches_social_tags(self):
		frappe.db.set_value("Blog Post", NEW, "custom_header_image_alt", "Open notebook beside a chart")
		try:
			_request(f"/blog/{NEW}")
			html = SPAPageRenderer(f"blog/{NEW}").render().get_data(as_text=True)
			self.assertIn('property="og:image:alt" content="Open notebook beside a chart"', html)
			self.assertEqual(blog_seo.get_blog_meta(NEW)["image_alt"], "Open notebook beside a chart")
		finally:
			frappe.db.set_value("Blog Post", NEW, "custom_header_image_alt", None)

	def test_non_article_pages_keep_generic_head(self):
		for path in ("blog", f"blog/{CAT}", "courses", "about"):
			_request("/" + path)
			html = SPAPageRenderer(path).render().get_data(as_text=True)
			self.assertNotIn("data-cf-blog", html, path)
			self.assertIn("<title>", html)

	def test_legacy_url_redirects_301(self):
		_request(f"/blog/{CAT}/{OLD}", "utm_source=x")
		r = BlogLegacyRedirectRenderer(f"blog/{CAT}/{OLD}")
		self.assertTrue(r.can_render())
		resp = r.render()
		self.assertEqual(resp.status_code, 301)
		self.assertEqual(resp.headers["Location"], f"/blog/{OLD}?utm_source=x")
		# any category segment leads to the same canonical post
		_request(f"/blog/other/{NEW}")
		self.assertTrue(BlogLegacyRedirectRenderer(f"blog/other/{NEW}").can_render())

	def test_redirect_only_for_old_blog_shape(self):
		for path in (
			f"blog/{NEW}",
			f"blog/{CAT}",
			"blog",
			f"blog/{CAT}/no-such-post",
			f"courses/{CAT}/{OLD}",
			f"blog/a/b/{OLD}",
		):
			_request("/" + path)
			self.assertFalse(BlogLegacyRedirectRenderer(path).can_render(), path)

	def test_sitemap_lists_only_canonical_blog_urls(self):
		_request("/sitemap.xml")
		r = BlogSitemapRenderer("sitemap.xml")
		self.assertTrue(r.can_render())
		resp = r.render()
		xml = resp.get_data(as_text=True)
		self.assertEqual(resp.status_code, 200)
		self.assertIn("application/xml", resp.headers["Content-Type"])
		url = frappe.utils.get_url
		self.assertIn(f"<loc>{url('/blog/' + OLD)}</loc>", xml)
		self.assertIn(f"<loc>{url('/blog/' + NEW)}</loc>", xml)
		self.assertNotIn(f"/blog/{CAT}/", xml)
		self.assertNotIn(f"<loc>{url('/blog/' + CAT)}</loc>", xml)
		self.assertNotIn(DRAFT, xml)
		self.assertEqual(xml.count(f"/blog/{OLD}</loc>"), 1)

	def test_sitemap_keeps_non_blog_entries(self):
		links = [{"loc": frappe.utils.get_url("/about"), "lastmod": "2026-11-16"}]
		self.assertEqual(blog_seo.canonicalise_sitemap_links(links), links)
