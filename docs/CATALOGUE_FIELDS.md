# Catalogue field contract

Draft 0.2, 13 December 2026. These are proposed logical keys for design and implementation planning. They do not describe an installed WordPress plugin or a frozen JSON API. Test them with the [pilots](PILOTS.md), then version the executable schema and WordPress mapping together.

## Records and relationships

| Record | Purpose and relationships |
| --- | --- |
| Brand | Supplier identity, official links and editorial introduction |
| Category | Browsing classification, with stable IDs and localized labels |
| Collection | Editorial family owned by a brand, linked to applicable categories and products |
| Product | Named product or model in a collection, with its own supported specifications |
| Variant | One evidenced combination of options for a product, with a supplier code when one exists |
| Asset | Image or document attached to a collection, product or specific variants |
| Source | Supplier page, document, catalogue or documented manual confirmation supporting a field |
| Showroom | Contact details reused in the footer, contact page and location pages |

A collection can have many products. A product can have many variants. Some suppliers publish collection-level technical combinations without identifiable products or codes. Preserve that scope until the product mapping is resolved. Do not create fictional SKUs to force a hierarchy.

Keep WordPress post IDs and attachment IDs in the importer mapping. Source record IDs should remain stable through a domain change, translation or migration. Keep the existing source IDs where they are suitable.

## Common fields

The requirement column describes a proposed default. A page specification may refine it with an explicit reason.

| Logical field | Type | Editor or source | Requirement and meaning |
| --- | --- | --- | --- |
| `id` | Stable string | Imported identifier or generated once | Required for create and update |
| `entity_type` | Controlled value | Record type | Brand, collection, product or variant |
| `brand_id` | Reference | Brand picker | Required for supplier catalogue entries |
| `collection_id` | Reference | Collection picker | Required for a product belonging to a collection |
| `product_id` | Reference | Product mapping | Required for a variant once its product is identified |
| `category_ids` | Reference list | Category picker | At least one for a browsable collection or product |
| `name.el`, `name.en` | Text | Localized editor | Name for each published language, preserving official model names |
| `slug.el`, `slug.en` | URL segment | Generated, editable | Unique published route, with redirect mapping when changed |
| `summary.el`, `summary.en` | Text | Editorial editor | Useful description for the published page, no invented claims |
| `description.el`, `description.en` | Rich text | Editorial editor | Optional longer explanation |
| `supplier_code` | String or null | Official source | Preserve punctuation and leading zeros, unknown is null |
| `gtin` | String or null | Verified official identifier | Optional, never generated from an internal ID |
| `material` | Controlled term plus original text | Supplier source | Required only when the page presents material information |
| `application_claims` | Claim list with source references | Supplier source and review | Optional, retain the exact scope of each claim |
| `asset_ids` | Ordered reference list | Gallery or file picker | Real assets for visible image and download sections |
| `source_refs` | Source and locator list | Extraction or manual entry | Required for imported identity and technical claims |
| `content_status` | Draft, reviewed, published or archived | Editorial workflow | New automated entries default to draft unless publication is authorized |
| `layout_id` | Approved layout key | Layout picker | Presentation choice, never changes technical facts |
| `section_order` | Ordered section keys | Section editor | Optional, using the sections supported by that layout |
| `seo.title`, `seo.description` | Localized text | Generated suggestion with manual override | Meaningful final metadata for each published route |

Status names are logical workflow labels. Map them to native WordPress statuses or plugin fields after inspecting the current site. Do not expose duplicate competing status controls.

## SEO and publication fields

These extend the proposed common fields. They are logical requirements, not installed WordPress meta keys. Each page specification selects the applicable fields and the eventual output owner.

| Logical field | Type / source | Future editing and update behaviour |
| --- | --- | --- |
| `seo.title.el`, `seo.title.en` | Editorial text with a generated default | Localized input; derive from record identity when no override exists; preserve manual edits on import |
| `seo.description.el`, `seo.description.en` | Editorial text with a generated suggestion | Localized input; summarize actual page content; preserve manual edits |
| `seo.social_image_id` | Asset reference | Media picker; default to an appropriate representative image; resolve through the Media Library mapping |
| `seo.indexing` | System default with an intentional editorial exception | Derive from environment, publication and route policy; supplier extraction cannot turn indexing on |
| `seo.canonical_target_id` | Optional internal record reference | Default to the page's own preferred language route; exceptional duplicate target must be explicit, not a copied supplier URL |
| `seo.schema_profile` | Derived entity/profile | Determine from actual record and available evidence; emit through the agreed owner; do not make arbitrary JSON-LD a required editing task |

Existing `summary`, technical rows, `source_refs`, asset alternatives and entity relationships provide the visible answers. Do not create a second conflicting set of technical facts for AEO. If a page needs editable questions/answers, specify the localized entries and evidence in its page specification before adding a shared field.

During integration, map each field to the existing or chosen SEO component's supported APIs. Regenerate affected metadata, social references, sitemap entries and caches when publication or a relevant field changes. Test that re-imports retain overrides and cannot expose drafts.

## Measurements, finishes and technical evidence

| Logical field | Type and proposed normalization | Scope and behaviour |
| --- | --- | --- |
| `dimensions.shape` | Controlled label with original supplier label | Rectangular, round, irregular or custom as applicable |
| `dimensions.width_mm` | Positive decimal or null | Physical width when known |
| `dimensions.length_mm` | Positive decimal or null | Tile length or product length, labelled appropriately |
| `dimensions.depth_mm` | Positive decimal or null | Depth for products that use it |
| `dimensions.height_mm` | Positive decimal or null | Height for products that use it |
| `dimensions.diameter_mm` | Positive decimal or null | For circular products |
| `dimensions.thickness_mm` | Positive decimal or null | Thickness only where applicable |
| `dimensions.kind` | Nominal, actual or unspecified | Preserve whether a stated size is nominal or measured |
| `dimensions.original` | Original value and unit | Preserve supplier notation before converting units |
| `colour_id`, `finish_id` | Stable option references | Supplier names and localized display labels stay linked |
| `surface_profile` | Supplier label or null | Relief, ribbed or other physical treatment if evidenced |
| `test_results` | List of standard, result, source and applicable IDs | Preserve test method and the specific finish or variant covered |
| `packing` | Optional pieces, area and weight with units | Record packaging basis and variant scope |
| `compatible_product_ids` | Reference list with evidence | Explicit compatibility only |
| `availability` | Verified value with timestamp or unknown | Missing catalogue data does not establish stock or discontinuation |

The mm normalization is a draft engineering choice. Display may use cm or metres according to the category. A supplier's nominal 60 × 120 cm can be stored as 600 × 1200 mm while retaining its original wording and nominal status. Do not infer thickness or test results from the format.

Store numbers independently from units. Distinguish unknown, not applicable and zero. Empty arrays mean no entries were supplied, unless the extraction explicitly establishes a complete empty set. Do not interpret absence from an incomplete crawl as proof that an option does not exist.

## Valid combinations

A variant or technical row links its product or collection scope, colour, finish, dimensions, thickness, supplier code, evidence and applicable assets. Separate lists of sizes and finishes are insufficient evidence of their combinations.

When a user chooses a colour or finish, the UI should show the supported next options. It must not silently select a different technical specification. Technical tables, filters, enquiry attachments and the importer must use the same combination records.

During design, include a case where one finish has fewer sizes, a case with no supplier code, and a case with incomplete technical evidence. Describe how each behaves in the page specification.

## Category-specific extensions

| Family | Additional fields to investigate with its pilot |
| --- | --- |
| Tiles and stone | Format, thickness, surface treatment, edge, special pieces, test results and packing |
| Sanitary ware | Installation, dimensions, connections, included parts and documented compatibility |
| Taps | Installation, spout dimensions, finish, controls and documented flow or pressure specifications |
| Furniture and kitchens | Dimensions or supported ranges, configuration, materials, basin or worktop compatibility and modules |
| Mirrors | Dimensions, frame finish, lighting, power and installation information |
| Enclosures and wall panels | Dimensions or ranges, profiles, materials, opening and installation details |
| Parquet | Construction, species, dimensions, finish, laying system and maintenance documents |
| Wellness and radiators | Dimensions, installation and the manufacturer's applicable technical requirements |
| Accessories and shading | Dimensions, material, finish, fixing or modular configuration |

These are investigation prompts. They are not universal required fields. Do not infer performance or suitability from a category name, image or finish label.

## Source and asset records

| Record fields | Meaning |
| --- | --- |
| Source `id`, `url`, `publisher`, `retrieved_at` | Where the information came from and when it was retrieved |
| Source `document_title`, `document_version`, `locator` | PDF page, table, selector or section that supports the value |
| Fact `field_path`, `source_refs`, `original_value`, `verification_state` | Provenance at the level needed to resolve a disagreement |
| Asset `id`, `source_url`, `role`, `applies_to_ids` | Stable identity, original file, purpose and correct product or variant |
| Asset `mime_type`, `width_px`, `height_px`, `checksum` | Retrieved file metadata used for processing and duplicate detection |
| Asset `alt.el`, `alt.en`, `caption.el`, `caption.en` | Contextual text, with decorative status recorded separately |
| Asset `credit`, `usage_note`, `source_ref` | Attribution and any known supplier usage restrictions |
| Asset mapping `wp_attachment_id`, `local_url`, `import_state` | Results of importing the real file into the Media Library |

Different crops or formats can belong to the same asset family. Do not overwrite an existing original just because its filename matches a new download. Download failure is a reported import state, not a successful upload.

## Field ownership and updates

| Owner | Typical fields | Proposed update rule |
| --- | --- | --- |
| Supplier | Codes, dimensions, technical facts | Stage changed values with evidence and report conflicts |
| Editor | Descriptions, image order, alt text and metadata overrides | Preserve manual edits during re-import unless an overwrite is explicitly selected |
| Presentation | Layout and section order | Preserve across supplier refreshes |
| System | IDs, attachments, search index and import history | Maintain through controlled mapping and regeneration |

Record field-level overrides so manual corrections remain traceable. An update payload should distinguish omitted fields from explicit clearing. Stable IDs should make retries safe. A source change that affects customer-visible claims needs an explicit update policy during implementation.

## Required behaviour of the future plugin

Manual entry and JSON/API/MCP imports use the same validation rules and relationships. An importer should provide a preview of changes, create/update counts, media results and actionable errors. A failed batch must not claim that every record succeeded. Resume or retry by record ID without duplicating products or media.

Saving or publishing a record must update the related category views, brand views, search data, enquiries and relevant caches. Preserve unpublished states. Do not keep a separate manually maintained catalogue for each interface.

Before implementation, add a mapping table from these logical keys to the actual WordPress records, taxonomies, fields and plugin APIs. WordPress field-library choice, multilingual mapping, existing content migration and large-batch strategy remain open.
