# External Repository Audit and Integration Decisions

**Target:** WebSandBox/autobot  
**Audit date:** 2026-12-03  
**Reviewed sources:** 27 repositories supplied for this work  
**Integration branch:** `feat/source-integrations-audit-0001`

## Executive decision

AutoBot is a Cloudflare Workers + D1 application with static HTML interfaces. Its current design keeps AI planning separate from provider-side repository writes, which are controlled by the immutable Approval Gate. The references below are therefore treated as source material, not as a mandate to transplant their stacks.

**Integrated in this change**
- Added this project-specific `AGENTS.md`, adopting the AGENTS.md convention while preserving AutoBot's runtime, approval, security, and deployment constraints.
- Added this audit register so future integrations have explicit fit, dependency, license, and safety gates.

**No third-party runtime dependency was added.** In particular, no Vercel, Neon, AI Gateway, Anthropic, Slack, or paid storage/runtime requirement was introduced. This is intentional: several otherwise promising projects require Node 24+, while AutoBot currently declares Node 22+.

## Source-by-source decisions

| # | Repository | What it provides | Fit | Decision |
|---:|---|---|---|---|
| 1 | [zskbot/emulate](https://github.com/zskbot/emulate) | Stateful local emulators for GitHub, Vercel, AI, Slack and other APIs; deterministic offline testing | High for tests | **Defer package install.** Its root manifest requires Node >=24 and pnpm >=11, while AutoBot's supported baseline is Node >=22 and npm. Revisit after a dedicated compatibility decision. |
| 2 | [zskbot/fx](https://github.com/zskbot/fx) | Native Zig coding-agent CLI, tools, MCP, skills, permissions and ACP | Medium as external developer tooling | **Reference only.** It is a separate native CLI, not a Worker library; the repository is large and the agent has shell capabilities that must not be transplanted into the API. |
| 3 | [zskbot/deepsec](https://github.com/zskbot/deepsec) | AI-assisted security review, diff scanning, triage and revalidation | High as a security workflow concept | **Do not run automatically.** Its README explicitly warns that large scans can cost thousands or tens of thousands of dollars. Consider a separately approved, capped security job; never make it a required paid runtime. |
| 4 | [zskbot/workflow-examples](https://github.com/zskbot/workflow-examples) | Durable workflow patterns, approvals, streaming, batching and framework adapters | Medium-high | **Adapt patterns only.** The examples are built around Workflow DevKit and several frameworks; implement only Cloudflare-compatible patterns if needed. |
| 5 | [vercel-labs/quickjs-wasi](https://github.com/vercel-labs/quickjs-wasi) | Snapshotable QuickJS runtime compiled to WASM | Low for current architecture | **Do not add.** Cloudflare Workers already execute in an isolate; embedding another JS runtime increases complexity and does not authorize untrusted code execution. |
| 6 | [vercel-labs/mdxjs-rs-turbopack](https://github.com/vercel-labs/mdxjs-rs-turbopack) | Rust MDX/Turbopack integration experiment | Low | **Not integrated.** Repository metadata points to a `turbopack` branch; the default README path was unavailable during this audit, and AutoBot does not currently use Turbopack. |
| 7 | [zskbot/wterm](https://github.com/zskbot/wterm) | Web terminal with WASM VT core, DOM renderer and framework adapters | Medium for a future dashboard terminal | **Defer UI integration.** Current AutoBot UI is static HTML without React/bundler. The repository development manifest requires Node >=24 and pnpm >=11. If adopted later, keep it read-only by default and connect only to an isolated runner. |
| 8 | [zskbot/nostics](https://github.com/zskbot/nostics) | Stable diagnostic codes, typed parameters, actionable fixes and reporters | High | **Adopt the diagnostic convention first.** The published package metadata declares MIT, but the package is not added yet. Evaluate its build/runtime output and dependency footprint before importing it into the Worker. |
| 9 | [zskbot/fx0](https://github.com/zskbot/fx0) | Agentic design-to-HTML application built on libfx, durable sessions, Redis/Neon and Vercel services | Low-medium as a design reference | **Reference UI/iteration ideas only.** Its persistence and durability architecture is Vercel-specific and would conflict with the current Cloudflare/D1 stack. |
| 10 | [zskbot/workflow-builder-template](https://github.com/zskbot/workflow-builder-template) | React Flow visual workflow editor, Workflow DevKit, integrations and generated TypeScript | Medium as a product concept | **Do not transplant.** Requires Next.js, Neon/Postgres, Better Auth and AI Gateway. A future AutoBot visual builder should emit validated workflow definitions for the existing approval system, not adopt this stack. |
| 11 | [zskbot/callscript](https://github.com/zskbot/callscript) | Parses model-authored JavaScript subset into a validated, inert JSON execution plan; bounded fan-out and resumable steps | Very high conceptually | **Priority technical spike, not yet enabled.** This could support safe Code Mode if the parser is proven compatible with Workers, plans are strictly bounded, tool schemas are allowlisted, and every write remains behind Approval Gate. Never execute the authored JavaScript itself. |
| 12 | [agentsmd/agents.md](https://github.com/agentsmd/agents.md) | Open format for repository-specific coding-agent instructions | High | **Integrated.** Added a tailored root `AGENTS.md` with AutoBot architecture, test commands, scope limits, secret handling and no-Production/no-merge policy. |
| 13 | [zskbot/zerolang](https://github.com/zskbot/zerolang) | Experimental graph-native programming language for agents | Low | **Do not integrate.** Its own README warns about breaking changes and security issues and recommends isolated workspaces. |
| 14 | [zskbot/ralph-loop-agent](https://github.com/zskbot/ralph-loop-agent) | Repeated AI SDK agent loop with verification, retries and stop conditions | Medium as a bounded orchestration pattern | **Do not enable autonomous loops.** If later used, require strict iteration/token/cost limits, deterministic completion checks and human approval for every side effect. |
| 15 | [zskbot/arcade](https://github.com/zskbot/arcade) | TypeScript CPU 3D renderer, terminal UI and agent-playable games | Low | **Not relevant to AutoBot's current developer-automation core.** Keep separate. |
| 16 | [zskbot/openwiki](https://github.com/zskbot/openwiki) | Source-grounded repository wiki, page citations, chat and refresh jobs | High as a docs feature concept | **Adapt source-citation and freshness concepts only.** The app requires Next.js, an eve agent, Neon Postgres and Vercel Blob; do not introduce those services. |
| 17 | [zskbot/ai-sdk-starter-xai](https://github.com/zskbot/ai-sdk-starter-xai) | Next.js streaming chatbot using AI SDK and xAI | Low-medium | **Reference provider abstraction only.** It is a standalone Next.js starter and requires provider credentials; keep AutoBot's existing Workers AI binding contract. |
| 18 | [zskbot/ai-sdk-reasoning-starter](https://github.com/zskbot/ai-sdk-reasoning-starter) | Next.js chatbot template with reasoning and multiple AI SDK providers | Low-medium | **Reference only.** No reason to replace the static interface or introduce AI SDK/provider dependencies. |
| 19 | [zskbot/ai-sdk-preview-python-streaming](https://github.com/zskbot/ai-sdk-preview-python-streaming) | FastAPI-to-Next.js Data Stream Protocol example | Medium for streaming protocol research | **Do not transplant.** AutoBot has no Python service; adapt the wire protocol only if streaming becomes an approved requirement. |
| 20 | [vercel-labs/ai-sdk-preview-internal-knowledge-base](https://github.com/vercel-labs/ai-sdk-preview-internal-knowledge-base) | AI SDK middleware RAG and guardrail example | Low-medium | **Do not integrate.** The repository is archived and its example expects Next.js, provider keys, Postgres and Blob storage. |
| 21 | [zskbot/workflow-magic-link-example](https://github.com/zskbot/workflow-magic-link-example) | Passwordless email and GitHub OAuth using durable Workflow hooks/webhooks | Medium | **Reuse flow concepts only.** AutoBot already has Worker-based auth/OAuth state handling; do not introduce Resend or Vercel Workflow as a prerequisite. |
| 22 | [zskbot/ai-sdk-computer-use](https://github.com/zskbot/ai-sdk-computer-use) | Browser/desktop control through Anthropic computer-use and Vercel Sandbox | Low and high risk | **Do not integrate.** Requires paid model credentials and Vercel Sandbox, and expands the execution surface beyond AutoBot's approved deterministic provider actions. |
| 23 | [zskbot/chat-sdk-deploy-bot](https://github.com/zskbot/chat-sdk-deploy-bot) | Slack deploy bot, GitHub Actions dispatch, production approval and notifications | High as an operations pattern | **Approval concept already covered.** AutoBot has its own immutable Approval Gate. Do not add Slack scopes, GitHub Actions write access or Vercel Workflow until separately requested. |
| 24 | [vercel-labs/next-docs-agentic-rag](https://github.com/vercel-labs/next-docs-agentic-rag) | Citation-backed retrieval and docs-based code review | Medium-high for future Ask AutoBot grounding | **Adapt retrieval/citation design only.** The example uses Gemini/Claude through AI Gateway and Next.js; a Cloudflare-native implementation must have explicit source allowlists and budget controls. |
| 25 | [zskbot/vercel-blob-ai-sdk](https://github.com/zskbot/vercel-blob-ai-sdk) | AI SDK tools for uploading, listing, downloading and deleting Vercel Blob assets | Low-medium | **Do not add Vercel Blob.** If artifact storage is approved, use Cloudflare R2 with tenant-scoped paths and approval-gated deletion. |
| 26 | [zskbot/sandcastle](https://github.com/zskbot/sandcastle) | Browser-accessible Linux desktop, terminal, editor and sandbox workspaces | Low and high cost | **Do not integrate.** Its README calls it a proof-of-concept/demo and its stack requires Vercel Sandbox and Neon. |
| 27 | [zskbot/vercel-deploy-codex-skill](https://github.com/zskbot/vercel-deploy-codex-skill) | Codex skill for Vercel preview deployments | Low for the selected platform | **Do not integrate into deploy path.** AutoBot's deployment target is Cloudflare Preview; retain the existing Cloudflare deployment controls. |

## Recommended integration sequence

### Phase A — completed in this PR
- Repository-specific agent instructions in `AGENTS.md`.
- This source register with explicit adoption/defer/reject decisions.
- No runtime dependency or infrastructure change.

### Phase B — safe engineering integrations (separate PRs)
1. **Diagnostics:** introduce stable diagnostic identifiers and typed error payloads in Worker/API responses. First prove the shape with tests; only then decide whether to add `nostics`.
2. **Offline provider tests:** revisit `emulate` after resolving its Node >=24 requirement against AutoBot's Node >=22 baseline. Do not silently upgrade the runtime.
3. **Code Mode spike:** evaluate `callscript` in a separate isolated package/test harness. Required gates: AST allowlist, no imports/globals/I/O, maximum steps/fan-out/serialized bytes, timeouts, schema validation, replay protection, and Approval Gate for writes.
4. **Repository knowledge:** prototype source-cited retrieval using existing GitHub read APIs and D1 metadata before considering a full RAG dependency.
5. **Terminal UI:** evaluate `wterm` only after the dashboard's frontend/build strategy is explicitly approved.

### Phase C — only after explicit product approval
- Durable workflow engine, visual workflow builder, artifact storage, computer use, autonomous loops, external chat integrations, and remote desktop/sandbox execution.

## Mandatory compatibility and security gates

Before adding any external package or source code:
- Confirm exact upstream repository, current default branch, maintenance status, and package release.
- Verify the license file and preserve required notices/attribution. No source code from these repositories was copied in this PR.
- Confirm Node/Workers compatibility, ESM/CJS behavior, bundle size, WASM requirements, and transitive dependencies.
- Review permissions, network egress, secret handling, multi-tenant isolation, data retention and deletion behavior.
- Add tests for failure paths and adversarial inputs.
- Keep all repository writes behind immutable human approval; never let model output become authorization.
- Verify on Preview only. No Production deploy, DNS change, D1 migration, OAuth secret update, or PR merge is authorized by this audit.

## Audit limitations

This was a repository metadata and README/package-manifest review, not a complete source-code, dependency-tree, CVE, license-text, or runtime penetration audit. The MDX/Turbopack repository did not expose a root README through the inspected default path. Any implementation spike must perform a deeper source and license review before adopting code.
