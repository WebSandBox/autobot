---
title: "Review repository quality"
agent: planner
mode: plan
---

# Objective

Review the repository for correctness, maintainability and security issues.

## Acceptance criteria

- [ ] Inspect the repository structure.
- [ ] Identify high-risk defects with file and line references.
- [ ] Propose a minimal patch for each confirmed issue.
- [ ] Recommend tests that validate the fixes.
- [ ] Produce a concise Markdown report.

## Constraints

- Do not access secrets or production resources.
- Do not deploy, push, merge or delete files.
- All proposed changes require human approval.
