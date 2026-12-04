/**
 * Narrow server-side adapter for the official Vercel v0 Platform SDK.
 * Keep this module isolated so requests without a configured key do not load
 * the SDK and tests can exercise the fail-closed path without provider access.
 */
export async function createV0Chat({ apiKey, message }) {
  if (typeof apiKey !== "string" || !apiKey) throw new Error("V0_API_KEY is required");
  if (typeof message !== "string" || !message.trim() || message.length > 8000) {
    throw new Error("Invalid v0 message");
  }

  const { createV0Client } = await import("v0");
  const client = createV0Client({ auth: apiKey });
  const response = await client.chats.create({ message: message.trim() });

  if (response.error) throw new Error("v0 chat creation failed");
  const chatId = response.data?.chat?.id;
  if (typeof chatId !== "string" || !chatId) throw new Error("v0 returned no chat identifier");

  let previewUrl = null;
  try {
    const preview = await client.chats.getPreview({ chatId });
    if (!preview.error && typeof preview.data?.url === "string") {
      previewUrl = preview.data.url;
    }
  } catch {
    // Generation may still be in progress; the chat itself was created.
  }

  return { chatId, previewUrl };
}
