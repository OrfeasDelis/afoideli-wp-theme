# Search, answer-oriented content and media

Project rules updated 13 December 2026. Additional implementation sources were checked on 13 December 2026. Recheck the linked primary documentation when implementing a search feature or making a claim about eligibility. These rules describe the intended publishing workflow. They do not certify the current preview for launch.

## Apply during design and implementation

For every new or substantially revised page family, complete the Search and publication section of [PAGE_SPEC_TEMPLATE.md](PAGE_SPEC_TEMPLATE.md) before calling its design baseline complete. Describe what the page needs now; mark unbuilt WordPress controls and runtime checks as pending. Spacing-only changes do not require a new SEO review.

These are project requirements chosen for this website, not a promise of rankings. They apply to the pilots, future manual entries and imported content.

| Page family | Purpose of its search landing page | Information and relationships to plan |
| --- | --- | --- |
| Homepage | Introduce Afoi Deli and its offering | Clear business identity, category links and both showrooms |
| Category | Help a visitor understand and browse a product type | Concise introduction, useful distinctions, real collection/product links and deliberate filter behaviour |
| Brand | Explain the supplier's offering through Afoi Deli | Accurate brand identity, original editorial context and available collections |
| Collection | Explain one manufacturer's collection and its choices | Brand/name, summary, documented range, images, product links and enquiry action |
| Product | Identify a specific model and support a choice | Model/code where known, collection, dimensions, valid options, technical evidence and relevant documents |
| Showroom/contact | Help a visitor find or contact the business | Consistent addresses, phones, emails and verified visiting information for each location |

Afoi Deli's role as distributor must remain distinct from the manufacturer's identity. Descriptions can include the team's real showroom or project experience when supplied and reviewed. Do not invent experience, reviews or installations.

## Content that answers a customer's questions

State the brand, collection or model and product category clearly. Explain what the product is and which choices are documented. Present useful technical facts in readable text and tables. Keep links to relevant supplier technical documents where available. Distinguish supplier facts from the company's editorial advice.

Use a descriptive page title and a clear main heading with a sensible heading hierarchy. Write an accurate description for the page's actual content. Avoid repeated keyword lists, arbitrary word-count targets and boilerplate copied across every collection. Review translated text as customer-facing content. [Title guidance](https://developers.google.com/search/docs/appearance/title-link)

Answer a question when the page has useful evidence to support the answer. Suitable examples concern available sizes, finishes, compatible parts or what information to bring to a showroom appointment. Do not fill every page with identical questions or imply technical suitability without support.

## AEO and AI search

For this project, answer engine optimization means making the visible information understandable, specific and traceable. It does not create a separate set of product facts. Use consistent names, explain units and keep answers close to their supporting specifications.

Google's current guidance does not require special AI markup or an llms.txt file for its generative search features. Treat structured data as part of normal search implementation. Do not promise inclusion, citation or ranking in an AI answer. An experiment for another service should identify that service and a measurable purpose. [Google AI guidance](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)

AGENTS.md and the project documents guide development. They do not need to become public catalogue pages and have no automatic search benefit.

## URLs, languages and discovery

- Give each published entity a stable preferred URL. Record old-to-new redirects when replacing existing live routes.
- Keep internal links, canonical tags and sitemap URLs consistent. Choose an intentional policy for filters and option parameters instead of indexing every combination automatically. [Canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
- Link Greek and English versions through the shared entity ID. Use the actual language routes and reciprocal hreflang relationships for real translations. A canonical should identify the preferred page within that language, rather than routinely collapsing English into Greek. Do not advertise a nonexistent translation. [Localized pages](https://developers.google.com/search/docs/specialty/international/localized-versions)
- Ensure published collections are reachable from meaningful brand and category pages. The important description and technical content should be present in rendered HTML. Links and buttons should retain their distinct navigation and action roles.
- Update search, category listings and sitemaps from published records. Drafts should remain outside those public discovery paths.

## Rendering and interactive layouts

Our implementation target is server-rendered identity, introduction, key specifications and discovery links. Keep technical facts as readable text or labelled tables, not solely in photographs, PDFs or configurator state. Use real links for navigation. Google recommends server rendering or prerendering in part because some crawlers cannot execute JavaScript. [JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics)

Accordions and tabs can keep the editorial layout compact. For substantive content, include their content in the HTML and make the controls accessible. Do not require a click, hover or animation to fetch the only copy of a key specification. A very large variant matrix may use separate linked product pages with useful summaries.

Use one descriptive primary H1 as our template convention, then headings that describe the actual sections. Keep category and product labels as text even when overlaid on images. Preserve the approved interface; SEO does not require adding a visible breadcrumb component.

## Route and variant decisions

Record the policy for each page family before implementing routes. These are proposed defaults to validate with the pilots and existing live URLs.

| Route type | Default to specify and test |
| --- | --- |
| Published category, brand, collection or product | A stable preferred URL per real language, descriptive metadata, appropriate internal links and sitemap inclusion when indexable |
| Option selection on the same product page | Preserve the selected combination in the share/enquiry link; normally use the underlying page as canonical when content is substantially the same |
| Separate variant landing page | Create only when it provides a distinct useful page; document its identity, content and canonical explicitly |
| Filter/sort or internal search results | Keep ordinary result combinations out of the sitemap; choose an indexing/crawl policy rather than generating a landing page for every combination |
| Draft, preview or review build | No public sitemap inclusion; keep review indexing restrictions until launch is explicitly prepared |
| Renamed or removed live page | Keep a URL mapping; redirect to a genuine replacement where appropriate, otherwise return the intended missing-page response |

Canonical annotations are signals, not access controls. Do not point materially different pages to a parent merely to reduce URL count. Coordinate any robots exclusions with noindex requirements, since a blocked crawler cannot read a page's noindex directive. [Canonical guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls) and [faceted navigation](https://developers.google.com/crawling/docs/faceted-navigation)

The reduced design catalogue is a preview choice. Its omitted routes and noindex settings are not instructions to delete the corresponding live pages.

## Images and documents

| Item | Project rule |
| --- | --- |
| Identity | Preserve a stable asset ID and original source, independent of filename |
| Filename | Use a short descriptive name with relevant brand, model and image role where useful, avoid keyword lists |
| Alt text | Describe what the image contributes in its page context, include product or finish identity only when supported |
| Decorative images | Use an empty alt value when the image adds no information beyond its context |
| Captions | Add useful context or credit when needed, do not repeat every alt value mechanically |
| Association | Attach an image to the exact collection, product or variant it represents |
| Representative image | Select a relevant image for the page's social preview and any applicable structured data |
| Dimensions | Keep original pixel dimensions, crop/focal-point choices and derived versions |
| Documents | Record title, type, language, version and linked entity, identify the download meaningfully |
| Publication | Confirm that the final URL serves the intended file and that any required credit is retained |

Google recommends relevant surrounding content and descriptive image information. W3C's guidance makes the text alternative depend on the image's purpose. A purely decorative image should not create repeated screen-reader announcements. [Google Images](https://developers.google.com/search/docs/appearance/google-images) and [W3C decorative images](https://www.w3.org/WAI/tutorials/images/decorative/)

As implementation choices, generate appropriately sized responsive versions, reserve image space to reduce layout movement and avoid eagerly downloading every gallery original. Prioritize the main visible image and defer suitable offscreen images. Decide size and compression budgets from actual page measurements. Do not force one file-size limit on swatches, room photography, drawings and PDFs.

Use real `img` elements with a usable `src` for catalogue photographs; CSS backgrounds alone are unsuitable for image discovery. Specify responsive sources and reserve dimensions. [Image discovery](https://developers.google.com/search/docs/appearance/google-images)

Keep original assets and a recoverable mapping to Media Library records. File migration should preserve relationships and redirects where relevant. A JSON URL alone does not establish that the image was uploaded to the site's hosting.

## Structured data

| Page | Direction to evaluate |
| --- | --- |
| Business and showrooms | Organization and appropriate LocalBusiness entities using the real location details |
| Brand or collection overview | Describe the actual page entity, avoid treating an entire catalogue as one purchasable SKU |
| Individual product | Product information matching the visible identity and supported specifications |
| Product variants | Evaluate ProductGroup and variant relationships only when the data and page behaviour support them |
| Helpful questions | Write visible answers where useful, do not add a blanket FAQ rich-result requirement |

Mark up information that is represented on the page and accurate. Do not invent prices, offers, availability, ratings, reviews, GTINs or supplier codes to satisfy a validator. Choose one owner for each markup type so the theme and SEO plugin do not produce conflicting identities. [Structured data policies](https://developers.google.com/search/docs/appearance/structured-data/sd-policies)

Google product-snippet eligibility currently requires qualifying offer or review information in addition to the product name. An enquiry-only page can still be useful even when it lacks the evidence for that enhancement. Do not use a zero price or a fabricated review as a substitute. [Product snippets](https://developers.google.com/search/docs/appearance/structured-data/product-snippet)

Variant markup must describe actual relationships and comply with the current feature requirements. The internal combination model may be more detailed than the markup shown to search engines. [Product variants](https://developers.google.com/search/docs/appearance/structured-data/product-variants)

The current Google documentation records the retirement of FAQ rich results in 2026. Useful questions can remain part of editorial content without a promised search enhancement. [Search documentation updates](https://developers.google.com/search/updates)

Showroom identity should use the same verified name, address, phone and email values as the shared footer and contact page. Do not add opening hours or services from memory. [Local business guidance](https://developers.google.com/search/docs/appearance/structured-data/local-business)

## WordPress editing and import ownership

The proposed SEO fields are defined in [CATALOGUE_FIELDS.md](CATALOGUE_FIELDS.md). Record the real WordPress/SEO-plugin mapping during integration. Inspect the existing installation before choosing a plugin. Assign one output owner for each title, description, canonical, language annotation, sitemap and schema entity so complementary plugins do not emit conflicting versions.

Generate sensible metadata defaults from reviewed record content and allow localized editorial overrides. Re-imports must preserve those overrides. Scrapers supply supplier facts and evidence; they must not copy a supplier's canonical URL onto our page or decide our publishing/indexing policy. Social preview images should use the imported asset mapping.

## Page experience and verification stages

Set image, font and script budgets when measuring a representative page, including a large gallery and mobile configurator. Target the current good Core Web Vitals thresholds: LCP at most 2.5 seconds, INP at most 200 milliseconds and CLS at most 0.1, assessed at the 75th percentile separately for mobile and desktop. Lab diagnostics guide development; they do not prove field results. [Web Vitals](https://web.dev/articles/vitals)

| Stage | Evidence to record |
| --- | --- |
| Design baseline | Completed page specification: intent, answers/facts, fields, readable layout, media and route policy |
| Template implementation | Inspect initial HTML and mobile rendering; check headings, links, metadata and applicable structured data on representative and sparse records |
| Editing/import integration | Manual entry and re-import preserve editorial metadata and asset associations; drafts stay outside public discovery |
| Launch | Check actual domain URLs, redirects, language pairs, sitemap, robots/noindex behaviour and the chosen markup owner |
| After launch | Review indexing and search performance, enquiry outcomes and real page experience; record AI visibility observations with query/date rather than promising stable placement |

A page specification should mark each item decided, implemented, verified or pending, with a reason where not applicable. A completed design document does not establish that the current theme already passes these checks.

## Publishing checks

Use the checks relevant to the release. They are implementation requirements to verify, not a reason to block unrelated design work.

| Check | What to establish |
| --- | --- |
| Record quality | Correct identity, sources, required fields and no unlabelled fictional content |
| Media | Correct files, usable alternatives, downloads and associations |
| Language | Correct text, route and translation relationships |
| Navigation | Category, brand, search and enquiry links resolve to the intended record |
| Metadata | Meaningful title and description, consistent canonical and applicable structured data |
| Migration | Existing important URLs retain their content or have a deliberate redirect |
| Indexing | Public launch pages can be crawled and are no longer covered by review-build noindex rules |
| Review environment | Local and staging access and indexing behaviour are deliberately configured |

Do not treat robots.txt as access protection. A noindex instruction must be accessible to a crawler to be observed. The current pack is built at the review stage, so production indexing needs explicit verification. [Google noindex guidance](https://developers.google.com/search/docs/crawling-indexing/block-indexing)

Use rendered-page inspection, appropriate structured-data validators and Search Console after deployment where available. Record observations instead of claiming guaranteed search placement. Avoid mass-producing low-value pages merely to expand keyword coverage. [Spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
