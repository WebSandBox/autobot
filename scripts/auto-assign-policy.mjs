import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function eligibleAssignees(candidateLogins, authorLogin) {
  const author = String(authorLogin ?? "").trim().toLowerCase();
  const candidates = Array.isArray(candidateLogins)
    ? candidateLogins
    : [candidateLogins];
  const seen = new Set();

  return candidates
    .flatMap((value) => String(value ?? "").split(/[\s,]+/))
    .map((login) => login.trim())
    .filter(Boolean)
    .filter((login) => {
      const normalized = login.toLowerCase();
      if (normalized === author || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const candidates = eligibleAssignees(
    process.env.ASSIGNEES ?? "",
    process.env.AUTHOR ?? "",
  );
  const output = candidates.join(",");
  const outputFile = process.env.GITHUB_OUTPUT;

  if (!outputFile) {
    throw new Error("GITHUB_OUTPUT is required when running as a workflow step.");
  }

  appendFileSync(outputFile, "assignees=" + output + "\n");
  console.log(
    output
      ? "Eligible assignees: " + output
      : "No eligible assignee remains after excluding the event author.",
  );
}
