// FILE: gitAttribution.ts
// Purpose: The optional "Created with Fhra" footer appended to the description of a
//          pull request Fhra creates.
// Layer: Git text helpers (pure)
// Exports: PULL_REQUEST_ATTRIBUTION_FOOTER, appendPullRequestAttribution

/** Last line of a pull request description Fhra creates. */
export const PULL_REQUEST_ATTRIBUTION_FOOTER = "Created with [Fhra](https://www.fhra.com/)";

// The linked footer, its plain form, and small URL variations all count as already attributed.
const PULL_REQUEST_FOOTER_PATTERN =
  /^created with (?:fhra|\[fhra\]\(https?:\/\/(?:www\.)?fhra\.com\/?\))$/i;

/**
 * Ends a pull request description with the Fhra footer, separated by a blank line.
 * A description that already carries the footer anywhere is returned unchanged.
 */
export function appendPullRequestAttribution(body: string): string {
  if (body.split(/\r?\n/).some((line) => PULL_REQUEST_FOOTER_PATTERN.test(line.trim()))) {
    return body;
  }
  const trimmed = body.trimEnd();
  return trimmed.length > 0
    ? `${trimmed}\n\n${PULL_REQUEST_ATTRIBUTION_FOOTER}`
    : PULL_REQUEST_ATTRIBUTION_FOOTER;
}
