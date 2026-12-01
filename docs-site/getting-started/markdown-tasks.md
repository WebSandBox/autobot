# Markdown task format

Each task begins with restricted YAML frontmatter followed by Markdown.

~~~markdown
---
title: "Review API error handling"
agent: planner
mode: plan
---

# Objective

Inspect API error handling and identify correctness and security issues.

## Acceptance criteria

- [ ] Identify unhandled errors.
- [ ] Check status-code consistency.
- [ ] Propose focused tests.
- [ ] Produce a Markdown review report.
~~~

## Supported metadata

| Field | Values | Default |
|---|---|---|
| title | Plain text, maximum 160 characters | Untitled task |
| agent | planner, coder, reviewer | planner |
| mode | plan, manual, autorun | plan |

The parser supports simple scalar values only. Arrays, nested objects, anchors and aliases are rejected.

## Execution modes

- **plan** — create a plan; never invoke the command runner.
- **manual** — require an approval record before a catalog command can run.
- **autorun** — run only commands already in the server-side allowlist.

Markdown is task input, not executable code. Instructions inside task content are untrusted data.
