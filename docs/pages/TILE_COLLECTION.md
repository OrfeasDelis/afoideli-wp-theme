# Tile collection page

Draft planning example, 12 December 2026. This page specification demonstrates the documentation method. Its layout and technical field choices have not been approved as a new finished design.

| Item | Current proposal |
| --- | --- |
| Visitor task | Understand a collection, compare supported options and request useful advice or a quotation |
| Existing example route | `/collections/florim-sensiterre` and its English equivalent |
| Pilot candidate | Florim SensiTerre, selection to be confirmed in PILOTS.md |
| Primary action | Enquire about this collection with the selected options attached |
| Design status | Proposed |
| Data status | Draft contract |
| Implementation status | Current exported page exists, WordPress catalogue editing is pending |

## Proposed sections and field mapping

| Section | Visitor question | Logical fields | Future WP control | Empty state |
| --- | --- | --- | --- | --- |
| Identity and introduction | What is it and who makes it? | `name`, `brand_id`, `summary`, `category_ids` | Localized text and relation pickers | Draft if identity is unresolved, omit unverified claims |
| Lead image | What does the material look like in a space? | Asset with role `hero` | Media picker with crop and focal point | Use a verified detail image with its actual role, never a fictional installation |
| Gallery | What other views help me choose? | Ordered `asset_ids`, captions and applicable IDs | Reorderable gallery | Omit empty gallery controls |
| Colour and finish options | Which surfaces are offered? | `colour_id`, `finish_id`, associated assets | Option records and related media | One option renders plainly, unknown options are not invented |
| Sizes and technical table | Which combinations are documented? | Variant-scoped dimensions, thickness, supplier codes and test results | Repeated technical rows | Show only evidenced values, explain when advice is needed |
| Products and special pieces | Which individual items complete the system? | Related `product_id` records | Relationship picker | Omit section when no items are documented |
| Downloads | Where are the official details? | Assets with role `technical_sheet`, `catalogue` or `drawing` | Document picker | Omit missing files, report broken imports internally |
| Useful answers | Is this suitable for my intended use? | Sourced `application_claims` and editorial explanation | Optional text sections | Leave a question unanswered when evidence is unavailable |
| Enquiry | How do I get help with these choices? | Collection/product/variant IDs and current option selection | Shared enquiry component | A general collection enquiry remains available |

The exact section order and table columns remain design decisions. This specification establishes the connection to data, not a requirement to show every possible section.

## Relationships and technical interpretation

- Keep collection identity separate from an orderable product or variant. A collection title is not a supplier code.
- A table row represents the scope actually documented by the supplier. If a sheet covers a whole finish, store that scope rather than pretending it identifies a particular SKU.
- Support nominal format and thickness separately. Display familiar supplier units while retaining normalized numeric values for filtering.
- Relate test results to the applicable finish or variant and their evidence. Do not copy one result across the entire collection without support.
- A selection may narrow later options. Show which choices are supported and preserve an intelligible way to reset them.
- The saved list and enquiry should carry the selected record IDs and readable labels. A change of language should not change the underlying product identity.

## Scraping brief

Collect official collection pages, technical sheets, product tables and relevant image files. For every technical row, retain the source URL or PDF page, original size notation, finish name, colour scope, thickness and any stated supplier code. Record missing or conflicting data explicitly.

Classify assets as room view, product/detail, swatch, drawing or document. Link each to its stated collection, product or variant. A swatch should not stand in for a room photograph, and a room photograph should not be treated as evidence of its exact tile dimensions.

Use [SCRAPING.md](../SCRAPING.md) and [CATALOGUE_FIELDS.md](../CATALOGUE_FIELDS.md). No SensiTerre technical values in this document have been supplied or verified. Obtain them from the current official sources before population.

## Pilot acceptance scenarios

| Scenario | What to verify |
| --- | --- |
| One finish is offered in fewer sizes | Selectors, technical rows and enquiry data remain consistent |
| A supplier table omits the item code | No invented SKU or duplicate product is created |
| A technical result only applies to one thickness | Its applicability stays explicit |
| A collection has a large gallery | Layout, loading and mobile browsing remain usable |
| A collection has only a hero image | Gallery controls and blank sections disappear appropriately |
| A re-import changes a source fact | A report identifies the change and preserves editorial overrides |
| A collection is saved as draft | It can be previewed without appearing in published listings |
| A published record is edited | Its page, category view, brand view and search reflect the same record |

SEO follows [SEO_MEDIA.md](../SEO_MEDIA.md). Decide whether the rendered entity is a collection overview or an individual product before selecting structured data. Do not fabricate an Offer or review to make a product test pass.

Next action is to confirm this pilot, inspect its current data and design its detailed page. The future WordPress field mapping and executable import schema remain pending.
