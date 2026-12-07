import { createKBrainClient } from "../kbrain/client";

/**
 * LszAgent: reads a provider's stored API key back from the local K-brain backend so the invite
 * prompt can tell a personal invite code from a missing or shared key. The key is only checked
 * for its format, never shown. Returns "" when nothing is stored.
 */
export async function readLszStoredApiKey(providerId: string): Promise<string> {
  const secrets = await createKBrainClient().revealProviderSecrets(providerId);
  return secrets.apiKey?.trim() ?? "";
}
