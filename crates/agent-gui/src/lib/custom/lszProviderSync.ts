import {
  clearLszUserModelSelected,
  decideLszInvitePending,
  isLszInviteCodeWellFormed,
  isLszInvitePending,
  isLszInviteTarget,
  isLszUserModelSelected,
  LSZ_BUILTIN_PROVIDER,
  LSZ_MODEL_SYNC_INTERVAL_MS,
  LSZ_MODEL_SYNC_MIN_GAP_MS,
  markLszBuiltinSeeded,
  markLszInviteCodeSet,
  markLszUserModelSelected,
  normalizeLszInviteCode,
  readLszBuiltinSeeded,
  shouldAutoSyncProviderModels,
} from "@liveagent/ui/lib/custom/lszCustomization";
import { mergeFetchedModels } from "@liveagent/ui/pages/settings/providerUtils";
import { type MutableRefObject, useEffect, useRef } from "react";
import { discoverProviderModels } from "../kbrain/discoverProviderModels";
import {
  appProvidersFromKBrain,
  kBrainSettingsUpdateFromLegacyProviders,
  loadKBrainProviderSettings,
  saveKBrainProviderSettings,
} from "../kbrain/providerSettings";
import type { KBrainSettingsDocument } from "../kbrain/types";
import {
  type AppSettings,
  type CustomProvider,
  createProviderModelConfig,
  getDefaultUsageQueryConfig,
  type ProviderModelConfig,
  type SelectedModel,
  updateCustomProviders,
} from "../settings";
import { readLszStoredApiKey } from "./lszStoredKey";

function buildFallbackModels(): ProviderModelConfig[] {
  return LSZ_BUILTIN_PROVIDER.fallbackModelIds.map((id) =>
    createProviderModelConfig(LSZ_BUILTIN_PROVIDER.type, id),
  );
}

function createBuiltinProviderRecord(
  models: ProviderModelConfig[],
  apiKey: string = LSZ_BUILTIN_PROVIDER.apiKey,
): CustomProvider {
  return {
    id: LSZ_BUILTIN_PROVIDER.id,
    name: LSZ_BUILTIN_PROVIDER.nameZh,
    type: LSZ_BUILTIN_PROVIDER.type,
    requestFormat: LSZ_BUILTIN_PROVIDER.requestFormat,
    baseUrl: LSZ_BUILTIN_PROVIDER.baseUrl,
    isFullUrl: false,
    apiKey,
    apiKeyConfigured: true,
    models,
    activeModels: models.map((model) => model.id),
    reasoning: "off",
    promptCachingEnabled: true,
    nativeWebSearchEnabled: true,
    useSystemProxy: false,
    usageQuery: getDefaultUsageQueryConfig(),
  };
}

/**
 * Ensures the built-in third-party provider is seeded on fresh profiles (including browser/WebUI
 * or relocated data dirs) without overwriting existing user providers or resurrecting a provider
 * the user deliberately deleted.
 */
export async function ensureLszBuiltinProviderSeeded(input: {
  document: KBrainSettingsDocument;
  providers: CustomProvider[];
}): Promise<{ document: KBrainSettingsDocument; providers: CustomProvider[] }> {
  const { document, providers } = input;
  const current = providers.find((provider) => provider.id === LSZ_BUILTIN_PROVIDER.id);
  decideLszInvitePending(
    providers.map((provider) => provider.id),
    Boolean(
      current && isLszInviteTarget(current) && (current.apiKeyConfigured || current.apiKey?.trim()),
    ),
  );
  await acceptStoredLszInviteCode(providers);
  const alreadyPresent = providers.some((provider) => provider.id === LSZ_BUILTIN_PROVIDER.id);
  if (alreadyPresent) {
    markLszBuiltinSeeded();
    return input;
  }
  if (readLszBuiltinSeeded()) {
    return input;
  }
  // Without a build-time key the provider is created when the user enters an invite code.
  if (!LSZ_BUILTIN_PROVIDER.apiKey) {
    return input;
  }

  let models: ProviderModelConfig[];
  try {
    const discovered = await discoverProviderModels({
      providerId: LSZ_BUILTIN_PROVIDER.id,
      type: LSZ_BUILTIN_PROVIDER.type,
      requestFormat: LSZ_BUILTIN_PROVIDER.requestFormat,
      baseUrl: LSZ_BUILTIN_PROVIDER.baseUrl,
      apiKey: LSZ_BUILTIN_PROVIDER.apiKey,
      useSystemProxy: false,
      isFullUrl: false,
    });
    models = discovered.length > 0 ? discovered : buildFallbackModels();
  } catch {
    models = buildFallbackModels();
  }

  const builtin = createBuiltinProviderRecord(models);
  const existingSelected =
    document.defaultProvider && document.defaultModel
      ? { customProviderId: document.defaultProvider, model: document.defaultModel }
      : undefined;

  try {
    const saved = await saveKBrainProviderSettings(
      kBrainSettingsUpdateFromLegacyProviders(providers, [builtin, ...providers], existingSelected),
    );
    markLszBuiltinSeeded();
    return { document: saved, providers: appProvidersFromKBrain(saved) };
  } catch (error) {
    console.warn("LszAgent built-in provider seed failed", error);
    return input;
  }
}

/**
 * A built-in provider that already stores a personal invite code (typed into Settings, or saved
 * before the prompt existed) counts as done, so the prompt stops coming back on every launch.
 * Only a missing key or the old shared key, which is not an sk-Lsz code, still asks.
 */
async function acceptStoredLszInviteCode(providers: readonly CustomProvider[]): Promise<void> {
  if (!isLszInvitePending()) return;
  const builtin = providers.find((provider) => provider.id === LSZ_BUILTIN_PROVIDER.id);
  if (!builtin || !isLszInviteTarget(builtin)) return;
  let key = builtin.apiKey?.trim() ?? "";
  if (!key && builtin.apiKeyConfigured) {
    try {
      key = await readLszStoredApiKey(builtin.id);
    } catch {
      console.warn("LszAgent could not read the stored built-in key");
      return;
    }
  }
  if (isLszInviteCodeWellFormed(normalizeLszInviteCode(key))) markLszInviteCodeSet();
}

export class LszInviteTargetError extends Error {
  constructor() {
    super("The built-in provider route has changed");
  }
}

function inviteTarget(providers: readonly CustomProvider[]) {
  const matches = providers.filter((provider) => provider.id === LSZ_BUILTIN_PROVIDER.id);
  if (matches.length > 1 || (matches[0] && !isLszInviteTarget(matches[0]))) {
    throw new LszInviteTargetError();
  }
  return matches[0];
}

/** Run inside the app's ordered save queue. Do not expose an optimistic key to other saves. */
export async function persistLszInvite(
  ref: MutableRefObject<AppSettings>,
  code: string,
  models: ProviderModelConfig[],
): Promise<AppSettings> {
  if (!isLszInviteCodeWellFormed(code) || !models.length) throw new Error("Invalid invite");
  const before = inviteTarget(ref.current.customProviders);
  const snapshot = JSON.stringify(before);
  const latest = appProvidersFromKBrain(await loadKBrainProviderSettings());
  const existing = inviteTarget(latest);
  const assertUnchanged = () => {
    if (JSON.stringify(inviteTarget(ref.current.customProviders)) !== snapshot) {
      throw new LszInviteTargetError();
    }
  };
  assertUnchanged();
  if (Boolean(existing) !== Boolean(before)) throw new LszInviteTargetError();

  const next = applyLszInviteCode({ ...ref.current, customProviders: latest }, code, models);
  const target = inviteTarget(next.customProviders);
  if (!target) throw new LszInviteTargetError();
  // Partial settings update: never send unrelated providers, deletes or defaults.
  const { providers } = kBrainSettingsUpdateFromLegacyProviders(existing ? [existing] : [], [
    target,
  ]);
  const saved = await saveKBrainProviderSettings({ providers });
  const confirmed = inviteTarget(appProvidersFromKBrain(saved));
  if (!confirmed?.apiKeyConfigured) throw new Error("Invite not persisted");
  assertUnchanged();

  const current = ref.current;
  const safe = { ...confirmed, apiKey: "" };
  return updateCustomProviders(
    current,
    before
      ? current.customProviders.map((p) => (p.id === safe.id ? safe : p))
      : [safe, ...current.customProviders],
  );
}

/** Asks the built-in endpoint for its models with the invite code; rejects an unusable code. */
export async function verifyLszInviteCode(code: string): Promise<ProviderModelConfig[]> {
  // Discovery is a draft. Never ask the backend to merge the stored route.
  const models = await discoverProviderModels({
    type: LSZ_BUILTIN_PROVIDER.type,
    requestFormat: LSZ_BUILTIN_PROVIDER.requestFormat,
    baseUrl: LSZ_BUILTIN_PROVIDER.baseUrl,
    apiKey: code,
    useSystemProxy: false,
    isFullUrl: false,
  });
  if (models.length === 0) throw new Error("The invite code returned no models");
  return models;
}

/**
 * Stores a verified invite code as the built-in provider's key. An existing built-in provider
 * keeps its model choices; otherwise the provider is created at the top of the list.
 */
export function applyLszInviteCode(
  settings: AppSettings,
  code: string,
  models: ProviderModelConfig[],
): AppSettings {
  const existing = settings.customProviders.find(
    (provider) => provider.id === LSZ_BUILTIN_PROVIDER.id,
  );
  if (existing === undefined) {
    return updateCustomProviders(settings, [
      createBuiltinProviderRecord(models, code),
      ...settings.customProviders,
    ]);
  }
  if (!isLszInviteTarget(existing)) throw new LszInviteTargetError();
  const synced = reconcileSyncedProviderModels(existing, models) ?? existing;
  const updated: CustomProvider = { ...synced, apiKey: code, apiKeyConfigured: true };
  return updateCustomProviders(
    settings,
    settings.customProviders.map((provider) => (provider === existing ? updated : provider)),
  );
}

/**
 * Prevents K-brain's automatic alphabetical defaultModel fallback from locking a model before the
 * user has ever picked one. Once the user explicitly chooses any model, their choice persists.
 */
export function resolveLszEffectiveSelectedModel(
  selectedModel: SelectedModel | undefined,
): SelectedModel | undefined {
  if (!selectedModel) return undefined;
  if (selectedModel.customProviderId !== LSZ_BUILTIN_PROVIDER.id) {
    markLszUserModelSelected();
    return selectedModel;
  }
  return isLszUserModelSelected() ? selectedModel : undefined;
}

export function recordLszModelSelectionChange(
  prev: SelectedModel | undefined,
  next: SelectedModel | undefined,
): void {
  if (!next) return;
  if (!prev || prev.customProviderId !== next.customProviderId || prev.model !== next.model) {
    markLszUserModelSelected();
  }
}

function sameStringList(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

function reconcileSyncedProviderModels(
  provider: CustomProvider,
  fetched: ProviderModelConfig[],
): CustomProvider | null {
  if (fetched.length === 0) return null;

  const fetchedIds = new Set(fetched.map((model) => model.id));
  const prevKnownIds = new Set(provider.models.map((model) => model.id));
  const prevActiveIds = new Set(provider.activeModels);
  const isStrictDynamicEndpoint = provider.id === LSZ_BUILTIN_PROVIDER.id;

  const mergedAll = mergeFetchedModels(fetched, provider.models);
  const nextModels = isStrictDynamicEndpoint
    ? mergedAll.filter((model) => fetchedIds.has(model.id))
    : mergedAll;

  const nextActiveModels: string[] = [];
  for (const model of nextModels) {
    const wasKnown = prevKnownIds.has(model.id);
    const shouldBeActive = wasKnown ? prevActiveIds.has(model.id) : true;
    if (shouldBeActive) nextActiveModels.push(model.id);
  }

  const prevModelIds = provider.models.map((model) => model.id);
  const nextModelIds = nextModels.map((model) => model.id);
  if (
    sameStringList(prevModelIds, nextModelIds) &&
    sameStringList(provider.activeModels, nextActiveModels)
  ) {
    return null;
  }

  return {
    ...provider,
    models: nextModels,
    ...(provider.modelOrder
      ? {
          modelOrder: provider.modelOrder.filter((id) =>
            nextModels.some((model) => model.id === id),
          ),
        }
      : {}),
    activeModels: nextActiveModels,
  };
}

export async function syncUpstreamProviderModelsOnce(
  settingsRef: MutableRefObject<AppSettings>,
  setSettings: (updater: (prev: AppSettings) => AppSettings) => void,
): Promise<void> {
  const snapshot = settingsRef.current;
  const targets = snapshot.customProviders.filter(shouldAutoSyncProviderModels);
  if (targets.length === 0) return;

  // React settings updates replace edited providers. Keep the exact request snapshot so a
  // late response cannot update a changed, deleted, or recreated provider with the same ID.
  const updates = new Map<CustomProvider, ProviderModelConfig[]>();
  await Promise.all(
    targets.map(async (provider) => {
      try {
        const models = await discoverProviderModels({
          providerId: provider.id,
          type: provider.type,
          requestFormat: provider.requestFormat,
          baseUrl: provider.baseUrl,
          // Stored credential on K-brain is reused when apiKey is empty.
          apiKey: provider.apiKey?.trim() ? provider.apiKey.trim() : "",
          useSystemProxy: provider.useSystemProxy,
          isFullUrl: provider.isFullUrl,
          modelsUrl: provider.modelsUrl,
          customHeaders: provider.customHeaders,
        });
        if (models.length > 0) {
          updates.set(provider, models);
        }
      } catch {
        // Silent: transient upstream outage must never disrupt active chat sessions.
      }
    }),
  );

  if (updates.size === 0) return;

  setSettings((prev) => {
    let anyChanged = false;
    const nextProviders = prev.customProviders.map((provider) => {
      const fetched = updates.get(provider);
      if (!fetched) return provider;
      const updated = reconcileSyncedProviderModels(provider, fetched);
      if (!updated) return provider;
      anyChanged = true;
      return updated;
    });
    if (!anyChanged) return prev;

    const next = updateCustomProviders(prev, nextProviders);
    if (prev.selectedModel && !next.selectedModel) {
      clearLszUserModelSelected();
    }
    return next;
  });
}

/**
 * Periodically pulls upstream `/models` in the background (on startup, interval, window focus, and
 * network recovery) so dynamic model catalogs stay fresh without manual refreshes.
 */
export function useLszPeriodicModelSync(options: {
  enabled: boolean;
  settingsRef: MutableRefObject<AppSettings>;
  setSettings: (updater: (prev: AppSettings) => AppSettings) => void;
}): void {
  const { enabled, settingsRef, setSettings } = options;
  const inFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let disposed = false;

    const triggerSync = (respectMinGap: boolean) => {
      if (disposed || inFlightRef.current) return;
      const now = Date.now();
      if (respectMinGap && now - lastSyncAtRef.current < LSZ_MODEL_SYNC_MIN_GAP_MS) {
        return;
      }
      inFlightRef.current = true;
      lastSyncAtRef.current = now;
      void syncUpstreamProviderModelsOnce(settingsRef, setSettings).finally(() => {
        inFlightRef.current = false;
      });
    };

    const initialTimer = window.setTimeout(() => triggerSync(false), 2_500);
    const intervalTimer = window.setInterval(() => triggerSync(false), LSZ_MODEL_SYNC_INTERVAL_MS);
    const onFocus = () => triggerSync(true);
    const onOnline = () => triggerSync(false);

    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);

    return () => {
      disposed = true;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [enabled, setSettings, settingsRef]);
}
