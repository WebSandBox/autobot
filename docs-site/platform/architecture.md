# Architecture

## Service boundaries

~~~mermaid
flowchart TD
  U[Browser / iPhone Safari] --> D[MkDocs Material docs]
  U --> API[Agent Runtime API]
  API --> P[Task Parser]
  P --> O[Agent Orchestrator]
  O --> PL[Planner]
  PL -->|approved plan| CO[Coder]
  CO -->|candidate patch| RV[Reviewer]
  RV -->|review verdict| G[Approval Gate]
  G -->|approved diff| W[Isolated Workspace]
  W --> R[Command Runner]
  R --> L[Structured Logs]
  R --> A[Artifacts and Unified Diff]
  L --> API
  A --> API
~~~

MkDocs is the documentation layer. It is not the task API, agent process or sandbox.

## Current implementation

- Node HTTP API with Bearer token authentication.
- Restricted Markdown frontmatter parser.
- Deterministic checklist planning.
- Approval records and structured logs; optional persistent JSON snapshots through AGENT_DATA_DIR.
- Fixed read-only command catalog.
- Opt-in Docker runner adapter, disabled by default.

## Planned implementation gates

| Gate | Deliverable | Safety condition |
|---|---|---|
| A | LLM provider and Planner/Coder/Reviewer handoff | Structured outputs, budgets, no direct tool execution |
| B | Durable task, approval and log store | Migration and recovery tests |
| C | Approval UI and immutable decision history | Explicit identity and action digest |
| D | Per-task repository workspace and unified diff | Disposable volume, no host mounts, no default network |
| E | Staging deployment | Health, auth, isolation and recovery tests |

Task Markdown, model output, repository files and tool output are untrusted. Models must never receive the Docker socket, host filesystem or deployment credentials.
