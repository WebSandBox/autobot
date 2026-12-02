const WORKER_ORIGIN = "https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev";

export async function onRequest({ request }) {
  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, WORKER_ORIGIN);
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
