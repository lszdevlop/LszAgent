import type { ProviderModelDiscoveryInput } from "@liveagent/ui/pages/settings/providerSettingsAdapter";
import { normalizeProviderModelConfigs, type ProviderModelConfig } from "../settings";
import { createKBrainClient } from "./client";

export async function discoverProviderModels(
  input: ProviderModelDiscoveryInput,
): Promise<ProviderModelConfig[]> {
  const response = await createKBrainClient().discoverProviderModels(input.providerId, input);
  const models = Array.isArray(response)
    ? response
    : response && typeof response === "object"
      ? (response as { models?: unknown }).models
      : undefined;
  if (!Array.isArray(models)) throw new Error("Malformed provider model discovery response");
  return normalizeProviderModelConfigs(models, input.type);
}
