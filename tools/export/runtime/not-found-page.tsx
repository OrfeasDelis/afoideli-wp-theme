// Added by the WordPress exporter (tools/export/instrument.mjs) to its own copy of the site, never to the site itself.
// The site's Not found page (not-found.tsx beside the (site) layout), rendered as a page at /afd-export-not-found and
// /en/afd-export-not-found: Next.js sends a 404's tree only in its client payload, so the server HTML of an address
// that does not exist has an empty body, and this route is how the exporter gets what the browser draws there.
export { default, generateMetadata } from "../not-found";
