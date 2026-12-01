# API Reference

All endpoints except health require Authorization: Bearer AGENT_API_TOKEN.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | Runtime health and sandbox readiness |
| POST | /api/tasks | Create task from Markdown |
| GET | /api/tasks/:id | Read task state |
| POST | /api/tasks/:id/plan | Generate deterministic plan |\n| POST | /api/tasks/:id/orchestrate | Run Planner → Coder → Reviewer using configured provider |
| POST | /api/tasks/:id/run | Request an allowlisted command |
| GET | /api/tasks/:id/logs | Read structured logs |
| GET | /api/tasks/:id/events | Stream events using SSE |
| POST | /api/tasks/:id/approvals | Create or decide approval |
| GET | /api/tasks/:id/artifacts | Read generated artifacts |

## Create task

~~~http
POST /api/tasks
Authorization: Bearer <token>
Content-Type: application/json

{
  "markdown": "---\ntitle: Review API\nagent: planner\nmode: plan\n---\n\n- [ ] Inspect routes"
}
~~~

Task and log storage is currently in memory. API compatibility may change before the first stable release.
