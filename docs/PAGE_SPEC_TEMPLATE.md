# Page specification template

Copy this file into `docs/pages/` and name it for a page family. Keep unconfirmed decisions visible. Delete instructional placeholders as the specification is completed.

## Identity and status

| Item | Entry |
| --- | --- |
| Page family and visitor task | TBD |
| Routes and languages | TBD |
| Primary action | TBD |
| Pilot collection or content record | Link to PILOTS.md entry |
| Design status | Proposed, approved baseline or revised |
| Data status | Draft, pilot verified or versioned |
| Implementation status | Preview, WordPress editing verified or import verified |
| Last reviewed date and commit | TBD |
| Approved decisions and unresolved assumptions | Separate lists with their source |

## Layout and information

| Section in reading order | Visitor question | Field keys | Editing control | Required condition | Behaviour when absent |
| --- | --- | --- | --- | --- | --- |
| Example section | What the visitor needs to know | Link to field contract | Text, gallery, relation picker or repeated rows | Explain when needed | Hide, show a truthful message or provide a useful alternative |

Describe desktop and mobile order, image ratios, long-title handling and whether an optional section can be reordered or disabled. Reuse shared components where applicable.

## New or changed fields

| Logical key and entity | Type and unit | Source and locator | Localized? | Validation and scope | Import owner | Scraping status |
| --- | --- | --- | --- | --- | --- | --- |
| TBD | TBD | Supplier, editor or system | EL/EN/shared | Include relationship and missing-value meaning | Supplier/editor/system | Available, needs extraction or unresolved |

Update CATALOGUE_FIELDS.md if the new key belongs to a shared contract. Link to it instead of maintaining two incompatible definitions.

## Relationships and interaction

- Record how the page relates to brands, categories, collections, products and variants.
- Describe option dependencies and the response to an invalid or unavailable combination.
- Define what enquiry actions carry forward, including selected product or variant and source page.
- Define back navigation, direct links, saved selections and language switching where relevant.
- Define keyboard operation, focus, accessible labels and reduced-motion behaviour.

## Assets and documents

| Slot | Role and applicable IDs | Source | Crop and focal point | Alt or caption needs | Missing or failed asset behaviour |
| --- | --- | --- | --- | --- | --- |
| TBD | Room scene, detail, swatch, drawing or PDF | URL and evidence | TBD | Localized and contextual | TBD |

Use the shared SEO_MEDIA.md rules. Identify where variant-specific images override general collection images.

## Search and publication

Complete this table during design using [SEO_MEDIA.md](SEO_MEDIA.md). Keep field meanings in CATALOGUE_FIELDS.md. Mark each decision proposed/decided and each implementation pending/verified separately.

| Decision | Page-specific requirement |
| --- | --- |
| Visitor intent and page identity | What this page helps someone find; brand, collection, model and distributor roles |
| Visible answers and evidence | Questions answered by the introduction, specifications or optional explanatory sections; source scope for technical claims |
| Readable structure | Primary H1, section headings and which facts/links are in initial HTML; accordion/tab and sparse-content behaviour |
| Metadata and ownership | Localized title/description defaults, editorial overrides, social image and eventual WordPress/SEO output owner |
| URLs and translations | Preferred EL/EN routes, canonical, available language pairs and legacy redirects |
| Options and discovery | Variant/filter URL policy, index/sitemap status, category/brand/product links and fields used by internal search |
| Structured data | Actual entity, evidence, chosen emitter and any unsupported fields or eligibility limits |
| Media and performance | Contextual alt needs, responsive image roles, main image loading, gallery/interaction budget and measurement plan |

| Customer question | Visible section / field | Evidence needed | Behaviour if evidence is missing |
| --- | --- | --- | --- |
| TBD | TBD | Supplier locator or reviewed editorial source | Omit claim, explain uncertainty or offer an enquiry |

There is no required FAQ count or SEO paragraph length. A technical table or a short explanation can answer the question. Do not add content solely to fill this template.

## Verification and handoff

| Scenario | Expected result | Actual result or pending work |
| --- | --- | --- |
| Representative content | TBD | Pending |
| Sparse information | TBD | Pending |
| Many options or long content | TBD | Pending |
| Greek and English, mobile and desktop | TBD | Pending |
| Manual entry and re-import | Same field meaning, no unintended overwrite | Pending integration |
| Search, categories and enquiry links | Correct record and selection | Pending |
| Initial HTML and page metadata | Identity, key facts and links readable; intended title/canonical/language output | Pending implementation |
| Sitemap, variant URLs and structured data | Consistent with page policy and verified facts; no duplicate emitters | Pending integration |
| Image loading and page experience | Record measured results and conditions; keep field data distinct from lab checks | Pending measurement |

Keep the checks relevant to this page. End with the next concrete action and remaining source-data needs. A mockup alone does not establish that the editing or import workflow works.
