export function eligibleAssignees(candidateLogins, authorLogin) {
  const author = String(authorLogin ?? "").trim().toLowerCase();
  const seen = new Set();

  return candidateLogins
    .flatMap((value) => String(value).split(/[\\s,]+/))
    .map((login) => login.trim())
    .filter(Boolean)
    .filter((login) => {
      const normalized = login.toLowerCase();
      if (normalized === author || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const candidates = eligibleAssignees(
    process.env.ASSIGNEES ?? "",
    process.env.AUTHOR ?? "",
  );
  const output = candidates.join(",");
  const outputFile = process.env.GITHUB_OUTPUT;

  if (!outputFile) {
    throw new Error("GITHUB_OUTPUT is required when running as a workflow step.");
  }

  const { appendFileSync } = await import("node:fs");
  appendFileSync(outputFile, `assignees=${output}\\n`);
  console.log(
    output
      ? `Eligible assignees: ${output}`
      : "No eligible assignee remains after excluding the event author.",
  );
}
