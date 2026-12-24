"""Add an editable "Header Image Alt Text" field to Blog Post (blog header image accessibility/SEO).

Adds a field only; existing posts and images are not changed (the new field starts empty).
"""

from frappe.custom.doctype.custom_field.custom_field import create_custom_fields

FIELD = {
	"fieldname": "custom_header_image_alt",
	"label": "Header Image Alt Text",
	"fieldtype": "Small Text",
	"insert_after": "meta_image",
	"description": (
		"Describe what the header image shows in one short, factual sentence (read by screen readers "
		"and search engines). Do not just repeat the article title. Leave blank only if the image is "
		"purely decorative."
	),
}


def execute():
	create_custom_fields({"Blog Post": [FIELD]}, ignore_validate=True, update=True)
