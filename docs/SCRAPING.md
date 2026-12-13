# Supplier extraction and import handoff

Draft workflow, updated 13 December 2026. Firecrawl can extract structured content using a supplied prompt and schema. It does not automatically load this repository's rules. The scraper or its operator must provide the relevant contract version, category requirements and source URLs.

## One field contract

The [field contract](CATALOGUE_FIELDS.md) defines the meanings. The [page specification](PAGE_SPEC_TEMPLATE.md) defines what a visitor sees. The scraper gathers facts and evidence. The importer maps those values into WordPress. Manual editing and automated imports should share the same validation rules.

After the pilot validates the field contract, create a versioned JSON Schema and example fixtures in a `contracts/` directory. Record any transformation between Firecrawl's extraction response and the canonical import format. Do not claim that a schema-valid response is factually verified.

## Extraction job inputs

| Input | Purpose |
| --- | --- |
| Contract version and category profile | Fields, types, units and optional sections to extract |
| Stable brand and collection identity | Correct record mapping across retries and languages |
| Approved supplier URLs and document scope | The pages and files to inspect |
| Relevant page specification | Image roles, technical-table scope and required relationships |
| Retrieval timestamp and job ID | Evidence and retry tracking, supplied by the runner |
| Existing mapping where available | Preserve IDs and distinguish create from update |

Do not pass hosting passwords or private customer data to an extraction job. Media URLs in supplier content remain sources until the importer has actually downloaded and registered the files.

## Reusable extraction instruction

Adapt the following to the chosen category and attach the current machine-readable schema when available.

> Extract the requested collection from the supplied official sources using the supplied field contract. Return structured facts with source references. Preserve supplier names, codes, original dimensions and units. Keep the scope of each size, finish, colour, thickness and technical claim. Return only combinations supported by the source. Use null or an explicit missing-information entry for unknown values. Distinguish missing information from not applicable. Record conflicting values with their sources. Classify images and documents and attach them only to the entities they depict or describe. Do not invent stock, prices, certifications, compatibility, dimensions or product codes. Do not turn marketing imagery into technical evidence. Separate editorial summaries from extracted facts. Record source URLs and PDF page or table locators where available.

## SEO/AEO handoff

Include the selected page specification's visitor questions, required technical evidence and asset roles in the job brief. These describe what to gather; missing evidence remains a review item.

Keep extracted facts separate from suggested summaries, alt text and metadata. Any generated editorial suggestion needs review. Preserve editor-owned text during later imports. The importer must not copy supplier canonical tags, robots directives, ratings or prices into our SEO settings. Publication, canonical targets and structured-data policy belong to the site's reviewed records and templates. Use [SEO_MEDIA.md](SEO_MEDIA.md) and the proposed SEO field mapping in [CATALOGUE_FIELDS.md](CATALOGUE_FIELDS.md).

## Example handoff shape

This example shows the proposed envelope only. It is not a complete import schema or production collection, and the IDs and URLs below are fictional.

```json
{
  "contract_version": "0.2-draft",
  "is_example": true,
  "job_id": "example-job",
  "records": [
    {
      "id": "example-collection",
      "entity_type": "collection",
      "brand_id": "example-brand",
      "category_ids": ["tiles"],
      "name": {"el": "Example", "en": "Example"},
      "content_status": "draft",
      "source_refs": ["source-1"],
      "asset_ids": [],
      "technical_combinations": []
    }
  ],
  "sources": [
    {"id": "source-1", "url": "https://example.com/collection", "locator": "Technical table"}
  ],
  "assets": [],
  "missing_fields": [
    {"record_id": "example-collection", "field": "technical_combinations", "reason": "No verified technical table supplied"}
  ],
  "conflicts": []
}
```

The proposed `technical_combinations` collection holds the combination rows described in CATALOGUE_FIELDS.md. Its detailed executable shape must be established with the pilot before an importer accepts it.

## Processing and validation

1. Retain the extraction response and source locators with the job. Keep large files out of the Git code repository and record their storage location.
2. Normalize dimensions and option labels while preserving original values. Check stable IDs, relationship targets, language fields and duplicate candidates.
3. Check evidence for technical combinations. Send conflicts and missing required information to a review report. Allow optional unknown fields without manufacturing values.
4. Preview creates and updates. Preserve editor-owned text, layout settings and manual overrides according to the agreed update policy.
5. Download and register actual image and document files in the Media Library. Validate the retrieved file type, use checksums and map attachment IDs. Report failures per asset and record.
6. Save drafts by default, or follow explicit authorization to publish eligible records. Return WordPress edit and preview URLs, counts and errors. Refresh affected search and listings when publication occurs.

Large batches should be resumable. A repeated run should update the same records, and interrupted media uploads should not silently duplicate the gallery. The implementation should also restrict server-side media fetches to permitted sources and reject private-network targets.

## Firecrawl and MCP

Choose the extraction endpoint appropriate to the job. The current Firecrawl v2 scrape JSON format embeds its schema and prompt inside the JSON format object. The Extract endpoint accepts a URL list and extraction instructions. Check the installed SDK and official endpoint documentation when implementing the runner.

MCP can expose catalogue import and review operations to a connected assistant. It does not replace the field contract or importer. Its tools should invoke the same validated operations used by JSON imports and manual editing.

Current documentation was checked at [Firecrawl Extract](https://docs.firecrawl.dev/features/extract) and [Firecrawl structured extraction](https://docs.firecrawl.dev/features/llm-extract). WordPress foundations are [custom content through REST](https://developer.wordpress.org/rest-api/extending-the-rest-api/adding-rest-api-support-for-custom-content-types/), [media uploads](https://developer.wordpress.org/rest-api/reference/media/) and the [MCP Adapter site-owner guide](https://github.com/WordPress/mcp-adapter/blob/trunk/docs/getting-started/site-owners.md).
