export async function onRequestGet() {
  return new Response(JSON.stringify({
    ok: true,
    service: "websandbox-autobot-preview",
    mode: "static-preview",
    runner: "GitHub-hosted Actions",
    dispatch: "manual-workflow_dispatch",
    persistentTasks: false,
    productionAccess: false
  }), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}
