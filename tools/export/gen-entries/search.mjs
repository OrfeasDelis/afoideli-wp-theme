// assets/js/gen/search.js: window.AFD.lib.search.
export default {
  name: "search",
  file: "search.js",
  doc: "The search matcher as the header's and the menu's search fields use it (components/shell/SearchPicks), and the results page's matching (lib/search/match.ts).",
  source: `
export { prepareSearch, findAll, searchAnswer } from "@/lib/search/match";
export { parseSearchDocument, SEARCH_KINDS } from "@/lib/search/document";
export { foldText, queryTokens, typedWords } from "@/lib/search/text";
export { MIN_QUERY_LENGTH, MAX_PICKS, isAsking, findPicks, resultsAddress, pickOptions, optionHref, pickLine, enterHref, nextActive } from "@/components/shell/SearchPicks/search-picks";
export { loadSearchDocument, loadedSearchDocument } from "@/components/shell/SearchPicks/search-loader";
`,
};
