// FILE: keywordQuery.ts
// Purpose: Prefix-word matching for keyword-searchable lists (bundled emoji, project
//   icons): every query word must start one of the option's words, so "cat" finds the
//   cat, not "education".
// Layer: Web lib
// Exports: matchesKeywordQuery

export function matchesKeywordQuery(query: string, ...fields: string[]): boolean {
  if (query.length === 0) return true;
  const words = fields.join(" ").toLowerCase().split(/\s+/);
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((queryWord) => words.some((word) => word.startsWith(queryWord)));
}
