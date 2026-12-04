/**
 * AutoBot integration catalog.
 *
 * This is a metadata registry, not an execution engine. Integrations remain
 * unavailable until a separately reviewed adapter is implemented and enabled.
 * Never store provider credentials or tenant data in this catalog.
 */
export const INTEGRATION_CATALOG_VERSION = 1;

export const INTEGRATIONS = Object.freeze([
  {
    id: "vercel-blob-ai-sdk",
    name: "Vercel Blob AI SDK tools",
    category: "storage",
    source: "https://github.com/zskbot/vercel-blob-ai-sdk",
    capabilities: ["upload", "list", "metadata", "download", "copy", "delete"],
    approvalRequired: ["delete", "bulk-delete"],
    runtime: "node-or-edge-adapter",
    status: "adapter-required",
    credentialNames: ["BLOB_READ_WRITE_TOKEN"],
  },
  {
    id: "workflow-magic-link-example",
    name: "Workflow magic-link and GitHub OAuth",
    category: "identity",
    source: "https://github.com/zskbot/workflow-magic-link-example",
    capabilities: ["email-magic-link", "github-oauth", "durable-wait"],
    runtime: "workflow-devkit",
    status: "design-only",
    credentialNames: ["RESEND_API_KEY", "GITHUB_AUTH_CLIENT_ID", "GITHUB_AUTH_CLIENT_SECRET"],
  },
  {
    id: "ai-sdk-starter-xai",
    name: "AI SDK xAI starter",
    category: "ai-provider",
    source: "https://github.com/zskbot/ai-sdk-starter-xai",
    capabilities: ["chat", "streaming", "tools", "reasoning"],
    runtime: "ai-sdk-6",
    status: "adapter-required",
    credentialNames: ["XAI_API_KEY"],
  },
  {
    id: "ai-sdk-reasoning-starter",
    name: "AI SDK reasoning starter",
    category: "ai-template",
    source: "https://github.com/zskbot/ai-sdk-reasoning-starter",
    capabilities: ["chat", "streaming", "reasoning", "provider-routing"],
    runtime: "nextjs-template",
    status: "template-only",
    credentialNames: ["AI_PROVIDER_API_KEY"],
  },
  {
    id: "ai-sdk-tool-as-package-template",
    name: "AI SDK tool package template",
    category: "tooling",
    source: "https://github.com/zskbot/ai-sdk-tool-as-package-template",
    capabilities: ["typed-tools", "zod-input-validation", "package-template"],
    runtime: "ai-sdk-package",
    status: "template-only",
    credentialNames: [],
  },
  {
    id: "ai-sdk-starter-braintrust",
    name: "AI SDK Braintrust agent starter",
    category: "observability",
    source: "https://github.com/zskbot/ai-sdk-starter-braintrust",
    capabilities: ["agent", "tracing", "evaluations"],
    runtime: "ai-sdk-5-template",
    status: "adapter-required",
    credentialNames: ["BRAINTRUST_API_KEY", "AI_PROVIDER_API_KEY"],
  },
  {
    id: "x402-ai-starter",
    name: "x402 AI and paid-tool starter",
    category: "payments",
    source: "https://github.com/zskbot/x402-ai-starter",
    capabilities: ["payment-required-api", "paid-tools", "mcp"],
    runtime: "nextjs-node",
    status: "disabled-until-approved",
    credentialNames: ["CDP_API_KEY_ID", "CDP_API_KEY_SECRET", "CDP_WALLET_SECRET"],
  },
  {
    id: "ai-sdk-starter-groq",
    name: "AI SDK Groq starter",
    category: "ai-provider",
    source: "https://github.com/zskbot/ai-sdk-starter-groq",
    capabilities: ["chat", "streaming", "tools", "reasoning"],
    runtime: "ai-sdk-6",
    status: "adapter-required",
    credentialNames: ["GROQ_API_KEY"],
  },
  {
    id: "ai-sdk-starter-deepinfra",
    name: "AI SDK DeepInfra starter",
    category: "ai-provider",
    source: "https://github.com/zskbot/ai-sdk-starter-deepinfra",
    capabilities: ["chat", "streaming", "tools", "reasoning"],
    runtime: "ai-sdk-6",
    status: "adapter-required",
    credentialNames: ["DEEPINFRA_API_KEY"],
  },
  {
    id: "ai-cli",
    name: "AI CLI",
    category: "developer-tools",
    source: "https://github.com/zskbot/ai-cli",
    capabilities: ["text", "image", "video", "audio", "mcp", "stdin-pipeline"],
    runtime: "node-cli",
    status: "external-tool",
    credentialNames: ["AI_GATEWAY_API_KEY"],
  },
  {
    id: "workflow-builder-template",
    name: "AI Workflow Builder",
    category: "workflow",
    source: "https://github.com/vercel-labs/workflow-builder-template",
    capabilities: ["visual-builder", "workflow-generation", "execution-history", "integrations"],
    runtime: "nextjs-node-postgres",
    status: "reference-template",
    credentialNames: ["DATABASE_URL", "BETTER_AUTH_SECRET", "AI_GATEWAY_API_KEY"],
  },
  {
    id: "vercel-multi-project-platform",
    name: "Vercel Multi-Project Deployment API",
    category: "deployment-provider",
    source: "https://vercel.com/docs/platforms/multi-project-platforms/quickstart",
    capabilities: ["project-provisioning", "immutable-deployments", "deployment-status", "stable-project-url"],
    runtime: "server-side-control-plane",
    status: "preview-only-disabled",
    credentialNames: ["VERCEL_TOKEN", "VERCEL_TEAM_ID"],
    safety: {
      allowedTargets: ["preview"],
      productionEnabled: false,
      publicDeploymentProtectionBypass: false,
      customDomainChangesAllowed: false,
    },
  },
]);

export function listIntegrations() {
  return INTEGRATIONS.map((item) => ({
    ...item,
    capabilities: [...item.capabilities],
    credentialNames: [...item.credentialNames],
    ...(item.safety ? { safety: { ...item.safety, allowedTargets: [...item.safety.allowedTargets] } } : {}),
  }));
}

export function findIntegration(id) {
  return INTEGRATIONS.find((item) => item.id === id) || null;
}
