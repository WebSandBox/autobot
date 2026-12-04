const DEFAULT_WORKER_ORIGIN = "https://autobot-cloud-api-preview.websandbox-autobot-staging.workers.dev";

export async function onRequest({ request, env }) {
  const incoming = new URL(request.url);
  const configuredOrigin = env?.WORKER_ORIGIN || DEFAULT_WORKER_ORIGIN;
  const workerOrigin = new URL(configuredOrigin);
  if (workerOrigin.protocol !== "https:") {
    return new Response("Worker origin must use HTTPS.", { status: 500 });
  }
  const target = new URL(incoming.pathname + incoming.search, workerOrigin);
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-host", incoming.host);
  const init = {
    method: request.method,
    headers,
    redirect: "manual"
  };
  if (request.method !== "GET" && request.method !== "HEAD") { init.body = request.body; init.duplex = "half"; }
  return fetch(new Request(target, init));
}
