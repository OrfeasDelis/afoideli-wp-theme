# Design, catalogue and WordPress workflow

Updated 13 December 2026. This is the working agreement for this repository. Detailed field choices remain proposals until tested with representative content and accepted for implementation.

## Purpose

Every approved page design should explain what information it needs, where that information comes from and how someone will edit it in WordPress. The scraper, importer and theme should share those meanings. Design work can continue while unknown supplier information is recorded for later collection.

## Current implementation and target

| Area | Current implementation | Agreed direction |
| --- | --- | --- |
| Catalogue | Exported pages and data files packaged with the theme | Collections and products editable through WordPress Admin |
| Search and listings | Read the exported catalogue | Read or index the same published WordPress records |
| Images | Catalogue URLs use the configured remote media store, with some static theme assets | Media Library uploads on the site's hosting initially, subject to a capacity check |
| Publishing | A rebuilt theme ZIP updates the snapshot | Manual editing and repeatable JSON imports, with API and optional MCP access |
| Development | Local WordPress and standalone previews | Continue design, then validate integration on a staging copy of the actual site |
| Catalogue plugin | No dedicated catalogue editing or import plugin is implemented | Build the shared model, editing screens and importer before launching that workflow |

GitHub stores development files. The deployed pack does not fetch catalogue records from GitHub on each visit. Activating the current ZIP does not import the pack into WordPress records. Existing pack routes take priority at their URLs, so routing and search must also be adapted during the WordPress integration.

[SPEC.md](../SPEC.md) documents the existing export runtime. Preserve its format and routing assumptions until an implementation change deliberately replaces them. Approved redesigns may differ from the original visual comparison site. Review the intended behaviour before updating old comparison expectations.

## Use these documents

| File | Purpose |
| --- | --- |
| [AGENTS.md](../AGENTS.md) | Shared instructions for coding assistants |
| [CATALOGUE_FIELDS.md](CATALOGUE_FIELDS.md) | Logical records, field meanings, ownership and variant rules |
| [PAGE_SPEC_TEMPLATE.md](PAGE_SPEC_TEMPLATE.md) | Reusable form for documenting a page family |
| [pages/TILE_COLLECTION.md](pages/TILE_COLLECTION.md) | Worked planning example for a complex collection page |
| [pages/SHARED_COMPONENTS.md](pages/SHARED_COMPONENTS.md) | Approved homepage, contact and shared navigation behaviour |
| [PILOTS.md](PILOTS.md) | One representative collection per current category and additional edge cases |
| [SCRAPING.md](SCRAPING.md) | Extraction instructions, evidence and the import handoff |
| [SEO_MEDIA.md](SEO_MEDIA.md) | Search, answer-oriented content, images and publishing rules |

## Session workflow

1. Identify the visitor's task and the page family. Check the existing fields and design before inventing another structure.
2. Sketch or implement the design with a representative collection. For each new content-bearing element, add its field mapping and behaviour to the page specification. Complete the SEO/AEO decisions at the same time: intent, visible answers, readable HTML, metadata, URLs, media and discovery.
3. Record what happens with missing information, a single option, many options, long names and mobile screens. A design should not depend on every supplier providing every field.
4. Mark the visual decision and field decision separately. A preferred layout does not establish that its example specifications are verified.
5. Implement the necessary display and editing behaviour within the authorized scope. Update the schema and importer mapping when a real data requirement changes.
6. Verify the affected behaviour and write a short handoff with the next concrete action. Keep unrelated work moving when one field is unresolved.

For each new field, record its key, entity, type, unit, source, language behaviour, editor control, import ownership, required condition and missing-value behaviour. The full table belongs in the relevant page specification or field contract, with a link from the other document.

## Milestones

| Milestone | What it establishes |
| --- | --- |
| Design baseline | Approved layout, content fields and documented SEO/AEO decisions for the page family |
| Pilot verified | The design works with representative and sparse data |
| Editing verified | An administrator can create and update the record through WP Admin |
| Import verified | JSON can create and update the same record, including media and relationships |
| Launch ready | The actual staging site passes the publishing checks relevant to the release |

Track these independently. A polished preview is not evidence that editing, importing or production deployment has been completed.

## Recorded decisions

| Decision | Basis | State |
| --- | --- | --- |
| Continue work in afoideli-wp-theme | User repository scope | Agreed |
| Shared header, search, footer and enquiry styling across the site | User requested universal components | Implemented in design branch, latest runtime baseline 96fd204 |
| Warm paper, charcoal, editorial typography and restrained interactions | Approved design iterations | Design baseline |
| Fourteen homepage categories with equal weight and adjustable card size | User-approved category iteration | Implemented preview |
| Category text overlays, underline interaction and no brand lists beneath cards | User-approved category iteration | Implemented preview |
| Minimal supplier band B | User selected alternative B | Implemented preview |
| Expandable menu and footer groups | User-approved navigation iterations | Implemented preview |
| Both showroom addresses, all listed phones and info@afoideli.gr for each | User explicitly confirmed shared email | Implemented preview |
| Contact choices use text and underlines, with preserved enquiry behaviour | User-approved contact iteration | Implemented preview |
| WordPress Admin becomes the catalogue editing workflow | User clarified daily publishing needs | Agreed target, integration pending |
| Local hosting for Media Library initially | Latest launch discussion | Target, hosting configuration unverified |
| JSON import and optional MCP use the same catalogue model | Latest automation discussion | Proposed implementation, unbuilt |
| One collection per category in a reduced design build | User requested removing all other collections from design review | Implemented subset with 13 pilots; enclosures remains pending |
| SEO/AEO requirements accompany each page design and its future editing/import fields | User requested shared optimization instructions | Documented requirements; runtime implementation and measurements remain to be verified |

## Current handoff

- Documentation was added against runtime commit `96fd204cb25aa2f125524f416c656f3b3b153449` on `design/home-navigation`.
- No production deployment or catalogue migration is recorded. Standalone previews simulate actions and do not prove live email delivery.
- The current export is a review build with indexing disabled. Do not label it production-ready merely because it installs in WordPress.
- Proposed field keys and the tile page specification require validation. The pilot choices are active design examples, with supplier verification and final field approval still pending. They are not existing WordPress meta keys or completed scraper mappings.
- The active design build uses `tools/design/pilots.json`. It keeps 13 collections and all 110 associated product routes, with the enclosures category waiting for its first real collection. Build and restore instructions are in PILOTS.md. The complete export remains unchanged.
- Use `npm run design:preview` or `npm run design:zip` for the focused design catalogue. The normal `dev` and `zip` commands intentionally still use the full source.
- Next, refine the Tiles/SensiTerre pilot and complete its page specification, including the SEO/AEO decisions in PAGE_SPEC_TEMPLATE.md. Pilot selection does not freeze its fields or verify its supplier facts.
- SEO_MEDIA.md now includes page-family requirements, rendering and variant policies, ownership and verification stages. CATALOGUE_FIELDS.md is draft 0.2 with proposed SEO inputs. This documentation update does not install an SEO plugin, change indexing or certify current pages as optimized.
- Validation for the reduced build: 178 packed routes per language, 1,245 internal links checked per language, 435 preserved interaction datasets per language, and consistent search/enquiry lookups. The PHP 8.3 pack reader and desktop/mobile browser checks in Greek/English passed. Browser checks covered filters, grouped product expansion, Itaca options, saving, search, homepage categories, footer contacts and omitted-route 404s. This does not certify live mail delivery or a new WordPress installation.
- Before WordPress integration, inspect the current site's collection types, fields, language plugin, media setup and relevant URLs. Their storage structure is still unknown.
- Before broad imports, create the versioned machine-readable schema from the tested field contract and verify the importer against it. These documents do not implement validation by themselves.

## Starting in another assistant

Codex reads repository AGENTS.md instructions in a configured coding workspace. Claude Code supports AGENTS.md and CLAUDE.md imports, so the root CLAUDE.md imports the shared file. Access to the correct checkout and branch is still necessary. A fresh chat, a GitHub connector, or a project with an old file attachment does not guarantee that the current instructions were loaded.

When automatic loading is uncertain, use this startup request.

> Open OrfeasDelis/afoideli-wp-theme on design/home-navigation. Read AGENTS.md and docs/WORKFLOW.md, then the specification for the page we are changing. Confirm the branch, current implementation and unresolved fields before continuing. Follow the shared catalogue and SEO rules for this task.

If the working branch changes, update the request. Do not merge this branch into another branch solely to make instruction loading automatic.

Instruction-loading references checked on 12 December 2026 are [Codex AGENTS.md](https://developers.openai.com/codex/guides/agents-md/) and [Claude Code memory](https://code.claude.com/docs/en/memory).
