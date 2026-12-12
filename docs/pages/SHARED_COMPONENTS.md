# Shared components and existing design baseline

Recorded on 12 December 2026 against runtime commit `96fd204`. This is a retrospective of approved design work and a proposed map to future WordPress fields. It is not evidence that these fields are already editable in WP Admin.

## Scope and approved behaviour

| Component | Approved behaviour | Proposed future data source |
| --- | --- | --- |
| Header and menu | Same navigation throughout the site, category groups expand with animated controls | Shared navigation and category records |
| Search | Shared dropdown and mobile trigger, useful results and keyboard access | Index of the published catalogue |
| Homepage categories | All 14 current categories have equal weight, image overlays and adjustable card size, no brand lists beneath | Category label, image, destination and editorial order |
| Supplier band | Minimal supplier treatment B | Ordered brand references and display assets |
| Services | Expandable service descriptions | Localized title and body per service |
| Showroom presentation | Equal importance for Peristeri and Kolonaki | Shared showroom records and photographs |
| Footer | Expandable navigation, both showroom addresses and all listed phones and emails remain available | Shared navigation and showroom records |
| Contact | Text-based request choices, clear submit action, showroom selection preserves the typed request | Shared enquiry types and showroom records |

Shared components apply to all relevant routes, including WordPress-native pages. This does not require every product family to share one content layout.

## Contact record baseline

| Showroom | Address used in the current theme | Public phones | Public email |
| --- | --- | --- | --- |
| Περιστέρι | Θηβών 196 & Αγ. Βασιλείου, 121 34 Περιστέρι | 210 5772304, 210 5766509 | info@afoideli.gr |
| Κολωνάκι | Κριεζώτου 7, 106 71 Αθήνα | 210 3627691, 210 3627736 | info@afoideli.gr |

The user explicitly confirmed using the same email for both. Reuse these values through one shared directory. Inspect current official contact information before changing addresses, phone numbers or adding opening hours.

## Fields to map during WordPress integration

| Entity | Logical fields | Editing control | Required behaviour |
| --- | --- | --- | --- |
| Category card | ID, localized name, asset ID, destination, order | Category editor and media picker | No change of importance caused by card size control |
| Brand band | Brand ID, display asset, destination, order | Brand selector | Keep accessible links and pause behaviour |
| Service | Stable key, localized heading and body | Repeated text group | Keyboard-operable disclosures and meaningful empty states |
| Showroom | ID, localized name and address, phones, email, photo, page link | Shared location editor | Same contact values in all placements |
| Enquiry type | Stable key, localized label and message prompt | Controlled settings | Preserve existing submission and validation semantics |
| Footer links | Destination, label, group and order | Shared navigation editor | Maintain direct access to contact details |

The four enquiry type keys currently used are `info`, `samples`, `project` and `showroom`. Changes to those keys must account for URL presets, validation, message delivery and existing links.

## Remaining verification

Review the site’s current WordPress storage before selecting the plugin implementation. Verify live email delivery separately from simulated standalone previews. Test shared changes on a product page, a collection page, contact, a native WordPress page and a missing-page response as appropriate to the change.

Next page specifications should reuse these shared behaviours and document only their specific field and layout requirements.
