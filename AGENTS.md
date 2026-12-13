# Shared project instructions

These instructions apply to work in `OrfeasDelis/afoideli-wp-theme`. The user's current instructions take precedence. Keep shared rules here so Codex and Claude work from the same source.

## Start a session

1. Check the current branch, working tree and relevant recent commits. Preserve uncommitted work. Do not assume a local checkout contains the latest GitHub changes.
2. Read [WORKFLOW.md](docs/WORKFLOW.md) for the current architecture, agreed direction and session handoff.
3. Read the specification for the page or component being changed. For catalogue work, also read [CATALOGUE_FIELDS.md](docs/CATALOGUE_FIELDS.md) and [PILOTS.md](docs/PILOTS.md). For scraping or imports, read [SCRAPING.md](docs/SCRAPING.md). For content, images, URLs or indexing, read [SEO_MEDIA.md](docs/SEO_MEDIA.md).
4. State briefly which page or shared component is in scope. Continue routine work without asking the user to reconfirm established decisions.

## Design and data together

- For a new section or a changed content requirement, document its purpose, field keys, source, relationships, empty state and WordPress editing control in the same change. Use [PAGE_SPEC_TEMPLATE.md](docs/PAGE_SPEC_TEMPLATE.md).
- Every new or substantially revised page specification must include the SEO/AEO decisions in [SEO_MEDIA.md](docs/SEO_MEDIA.md) and PAGE_SPEC_TEMPLATE.md: visitor intent, readable facts, metadata, discovery, URL/variant policy, media and verification. Record these during design and carry them into WordPress editing and import requirements. Keep design decisions, implemented behaviour and measured results separate.
- Keep requirements proportional to the change. A spacing adjustment does not need a new catalogue schema, a full site audit or a change to every page specification.
- Distinguish user-approved decisions, implementation observed in code, proposals and unresolved questions. Record the relevant commit or source. Do not describe a proposed plugin, import action or schema as implemented.
- Treat a design freeze as an approved baseline. Record subsequent changes and their effect on data, scraping, imports and templates.
- Apply shared navigation, search, footer, enquiry controls and design tokens through shared components across all applicable pages and both languages. Page-specific content layouts may differ by product family.
- Preserve the approved editorial direction and functional links. Keep keyboard access, visible focus, meaningful labels, mobile behaviour and reduced-motion support when changing interactions.

## Catalogue and evidence

- Use stable record IDs and explicit relationships. A title, URL, translated name or image filename is not a permanent identity.
- Model only source-supported combinations of product, colour, finish, size and thickness. Never generate every possible combination from separate lists.
- Record technical facts with their source and scope. Preserve the supplier's original value and unit alongside normalization when needed.
- Unknown information remains unknown. Do not invent specifications, manufacturer codes, GTINs, compatibility, prices, stock, certifications or lead times to fill a design.
- Keep supplier facts, editorial writing and presentation choices distinguishable. Label fictional design fixtures and prevent their publication.
- Preserve the full catalogue source. The user requested a reduced design build with one collection per category. Use `tools/design/pilots.json` and `npm run design:build` to create that separate subset, retaining every product and configuration within the selected collections. Do not silently restore the full catalogue in design previews.

## WordPress implementation

- The current runtime serves an exported catalogue pack. The target is WordPress-managed records, Media Library assets and a companion catalogue plugin with manual editing and imports. That integration is still to be built.
- Inspect the existing site's content types and fields before choosing new WordPress storage mappings. Reuse suitable structures and document migrations.
- Keep the catalogue model and importer in a plugin. Keep presentation in the theme. Specify the same field semantics for manual entry, JSON imports and future API or MCP actions.
- Work on Local or staging during development. Deploying or merging is a separate action requiring user authorization. An authorized deployment does not require repeated permission for its routine steps.
- Do not change another repository, hosting provider or storage service merely because a document mentions it. Current implementation work is scoped to this repository.

## Finish a session

- Update the relevant page specification and the compact handoff in WORKFLOW.md when decisions or implementation status change. Avoid duplicating entire conversations.
- Run checks relevant to the change. For shared UI, sample multiple page families, Greek and English, desktop and mobile. For imports, verify updates, identity, field ownership and media behaviour. Report actual results and limits.
- Commit related documentation with the change where practical. Describe what changed, what remains proposed and any concrete blocker. Never claim these files guarantee that an assistant in an unrelated chat has read them.
