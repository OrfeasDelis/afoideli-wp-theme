# Representative collections

Updated 12 December 2026. The user requested one collection per product category in the active design catalogue. The full exported source remains intact. These are working selections from the existing pack, chosen to exercise the layouts, not a declaration that technical facts or final designs have been approved.

## Active design selection

The current export has 14 category IDs. Thirteen have representative collections. Enclosures has no collection data, so its existing category and enquiry page remains available without fabricated products.

| Category ID | Current label | Selected collection ID | Design coverage |
| --- | --- | --- | --- |
| `tiles` | Πλακάκια | `florim-sensiterre` | Colours, surfaces, dimensions, special pieces |
| `sanitary` | Είδη υγιεινής | `ceramica-cielo-itaca` | Ceramic finishes, product types, configurator |
| `furniture` | Έπιπλα μπάνιου | `ceramica-cielo-ares` | Cabinet/basin combination, finishes and gallery |
| `mirrors` | Καθρέπτες | `antonio-lupi-collage` | Image-led collection with sparse structured product data |
| `enclosures` | Καμπίνες | Pending, no collection in this export | Keep the existing enquiry page; add a real pilot later |
| `accessories` | Αξεσουάρ | `decor-walther-brownie` | Small product family |
| `taps` | Μπαταρίες | `fantini-nostromo` | Many products, finishes and product groups |
| `natural-materials` | Φυσικά υλικά | `euval-matheria` | Colour/material range |
| `parquet` | Παρκέ | `original-parquet-impregnati` | Wood colours and collection presentation |
| `wall-panels` | Πάνελ τοίχου | `4design-arch` | Multiple profiles and technical product pages |
| `kitchens` | Κουζίνες | `scavolini-poetica` | Compositions and door types |
| `wellness` | Wellness | `effe-yoku` | System and product choices |
| `radiators` | Καλοριφέρ | `tubes-terre` | Models and colour range |
| `shading` | Σκίαστρα | `mutina-emisferi` | Modular product and colour range |

Every collection uses `/collections/<collection-id>` in Greek and `/en/collections/<collection-id>` in English. All 110 product routes belonging to these collections remain available. No finish, dimension, gallery, technical document or configurator dataset is intentionally reduced.

## Build and restore

The selection lives in [tools/design/pilots.json](../tools/design/pilots.json). It is a design-build configuration, not the future WordPress import schema.

1. Start with the complete export in `theme/afoideli/data`, produced by the existing export workflow or recovered from the full theme ZIP. Generated data stays outside Git as before.
2. Run `npm run design:build`. This writes `.work/design-theme/afoideli` and `.work/design-catalogue-report.json` without modifying the source theme.
3. Run `npm run design:verify` for relationship, source preservation, search and interaction-data checks.
4. Run `npm run design:preview` to review the subset locally, or `npm run design:zip` to produce `dist/afoideli-design-pilots-v10.zip` for Local WordPress.

Category listings, populated subcategories, collection grids, related cards, search indexes/cards, enquiry lookup tables and visible counts follow the subset in both languages. Products are retained by their existing collection relationship. The supplier directory and approved supplier band remain intact. Brands without a selected collection show a short empty state. Homepage/menu category photographs use their selected collection where available.

The design build has a separate shortlist key so old full-catalogue selections do not introduce removed products. It does not erase the existing full-catalogue shortlist. Its content version prevents cached full search data from appearing in the reduced build.

To swap a pilot, edit its ID in the configuration and rebuild from the full source. To restore the full catalogue, use the normal `npm run zip` or `npm run dev` with the original source theme. Do not use the already reduced build as the source for another reduction. Theme installation updates the exported snapshot; it does not delete WordPress Admin records, modify the database or import the collections into WordPress.

This review build remains `noindex`. It is not a production catalogue removal or a live URL migration. All other design and WordPress integration milestones remain separate.

## Implementation notes

| Field | Role and source | Editing / missing behaviour |
| --- | --- | --- |
| `categories.<category-id>` in the design configuration | One existing exported collection ID per category | Change in Git and rebuild; `null` retains the empty category. A missing or mismatched ID fails the build |
| `FrameNav.menu.categoryImages` in generated shell data | Category image URLs derived from the chosen collection cards | Generated during the build; the menu falls back to existing category art when absent |
| `manifest.version` | Content hash version for cache separation | Generated, optional for existing full packs |
| `manifest.catalogue` | Design selection and original file checksums | Generated provenance; never treated as product facts |

There is no new WordPress Admin control in this change. During the future catalogue integration, a collection selector can use the same category/collection relationship. Its storage mapping remains unbuilt. This reduction changes design visibility only, with no new scraping fields or supplier claims.

## Selecting a pilot

Prefer a collection with current official information, representative imagery and enough genuine variation to test its page. Include a realistic missing-information case. Select by how well it exercises the data model as well as visual appeal.

Start with the tile pilot and one structurally different category to uncover shared-model problems early. Extend to the remaining categories as their designs are developed. There is no need to finish all 14 before improving a shared component.

For each selected pilot, add the internal ID, official source URLs, page specification, design approval, field review and import result. Use separate statuses for each. A design selection does not verify its technical facts.

## Additional cases

Use existing real records where possible for a long title, many images, no gallery, missing dimensions, one option, incompatible options and incomplete translation. A labelled fictional fixture may test layout or validation, but must be excluded from published content.

When a pilot exposes a new field, update the field contract and its page specification. The extraction instructions and future JSON schema must receive the same change. The WordPress plugin should then validate and display the field consistently.
