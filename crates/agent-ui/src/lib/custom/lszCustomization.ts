import type { CodexRequestFormat, CustomProvider, ProviderId } from "../settings/types";

/**
 * Centralized customization config for LszAgent.
 * Keeping brand, security switches, and built-in endpoint settings in one standalone
 * module minimizes touchpoints in upstream files for conflict-free git rebases/merges.
 */
export const LSZ_APP_NAME = "LszAgent";

/** Disables the "eye" button and secret-reveal endpoints for API keys in Settings. */
export const LSZ_DISABLE_API_KEY_REVEAL = true;

/** Disables automatic/manual update checks and release announcements when set to true. */
export const LSZ_DISABLE_AUTO_UPDATE = false;

/**
 * The update announcement no longer opens by itself after an update: it opened over the invite
 * code prompt, and clicking it closed that prompt. Settings → About can still show it.
 */
export const LSZ_AUTO_SHOW_RELEASE_ANNOUNCEMENT = false;

/** Periodic interval (5 minutes) for refreshing upstream `/models` in the background. */
export const LSZ_MODEL_SYNC_INTERVAL_MS = 5 * 60 * 1000;

/** Minimum gap (60 seconds) between focus/online-triggered model refreshes. */
export const LSZ_MODEL_SYNC_MIN_GAP_MS = 60 * 1000;

/** Set to true if user-added providers should also auto-poll `/models` periodically. */
const LSZ_AUTO_SYNC_USER_PROVIDERS = false;

type ViteImportMetaEnv = {
  VITE_LSZ_BASE_URL?: string;
  VITE_LSZ_API_KEY?: string;
  VITE_LSZ_PROVIDER_NAME?: string;
};

function readViteEnv(): ViteImportMetaEnv {
  try {
    return ((import.meta as unknown as { env?: ViteImportMetaEnv }).env ?? {}) as ViteImportMetaEnv;
  } catch {
    return {};
  }
}

const env = readViteEnv();

// String.fromCharCode(0x9ed8, 0x8ba4, 0x63a5, 0x53e3) === "默认接口"
const DEFAULT_PROVIDER_NAME_ZH = String.fromCharCode(0x9ed8, 0x8ba4, 0x63a5, 0x53e3);

export const LSZ_BUILTIN_PROVIDER = {
  id: "lsz-builtin",
  nameZh: env.VITE_LSZ_PROVIDER_NAME?.trim() || DEFAULT_PROVIDER_NAME_ZH,
  nameEn: env.VITE_LSZ_PROVIDER_NAME?.trim() || "Default API",
  type: "codex" as ProviderId,
  requestFormat: "openai-responses" as CodexRequestFormat,
  baseUrl: env.VITE_LSZ_BASE_URL?.trim() || "http://142.91.102.27:8317/v1",
  // Public builds offer an optional shortcut for setting up the default provider.
  apiKey: env.VITE_LSZ_API_KEY?.trim() || "",
  fallbackModelIds: [
    "gpt-6.2-astra",
    "gpt-6.2-sol",
    "gpt-6.1-terra",
    "gpt-6.1-sol",
    "gpt-6-chat-thinking",
    "gpt-6-astra",
    "gpt-6-luna",
    "gpt-6-sol",
    "gpt-5.6-terra",
    "gpt-5.6-sol",
    "gpt-5.6-luna",
    "codex-auto-review",
    "grok-4.7",
    "grok-4.7-build-fast",
    "grok-4.6",
    "grok-4.5",
    "grok-4.3",
    "grok-4.20-0309-reasoning",
    "grok-4.20-0309-non-reasoning",
    "grok-4.20-multi-agent-0309",
    "grok-3-mini",
    "grok-3-mini-fast",
    "grok-build-0.1",
    "grok-composer-2.5-fast",
    "MiniMax M3.1 Flash Free",
    "MiMo 2.6 Pro Free",
    "MiMo 2.6 Flash Free",
    "GLM 5.3 Flash Free",
    "DeepSeek V4.1 Flash 1017 Free",
    "Qwen 3.8 Flash Free",
    "GPT-6 Luna Free",
    "DeepAI Cyber Free",
    "Solar Mini 4 Free",
    "Glyph Cluster Free",
    "muse-ember",
    "gpt-image-2.6",
    "gpt-image-2.5",
    "gpt-image-2",
    "gpt-image-1.5",
    "grok-imagine-image-2.0",
    "grok-imagine-image-quality",
    "grok-imagine-image",
  ] as readonly string[],
} as const;

const BUILTIN_SEEDED_STORAGE_KEY = "lszagent.builtin-provider-seeded.v1";
const USER_SELECTED_MODEL_STORAGE_KEY = "lszagent.user-selected-model.v1";
// Both versions record a past setup choice, never proof of a valid credential.
const LEGACY_INVITE_CODE_SET_STORAGE_KEY = "lszagent.invite-code-set.v1";
const INVITE_CODE_SET_STORAGE_KEY = "lszagent.invite-code-set.v2";

type LszRoute = Pick<CustomProvider, "id" | "baseUrl"> & Partial<CustomProvider>;

function endpoint(value?: string): string {
  return value?.trim().replace(/\/+$/, "") ?? "";
}

/** Automatic invite setup and background sync only target the original route. */
export function isLszInviteTarget(provider: LszRoute): boolean {
  return (
    provider.id === LSZ_BUILTIN_PROVIDER.id &&
    endpoint(provider.baseUrl) === endpoint(LSZ_BUILTIN_PROVIDER.baseUrl) &&
    provider.type === LSZ_BUILTIN_PROVIDER.type &&
    provider.requestFormat === LSZ_BUILTIN_PROVIDER.requestFormat &&
    !provider.isFullUrl &&
    !provider.modelsUrl?.trim() &&
    !provider.customHeaders?.length &&
    !provider.useSystemProxy &&
    !provider.usageQuery?.enabled &&
    !provider.usageQuery?.baseUrl?.trim()
  );
}

/** A masked default key must not follow a newly entered destination. */
export function lszDefaultDestinationChanged(
  previous: CustomProvider | undefined,
  draft: Pick<CustomProvider, "baseUrl" | "modelsUrl" | "usageQuery">,
): boolean {
  if (
    previous?.id !== LSZ_BUILTIN_PROVIDER.id ||
    endpoint(previous.baseUrl) !== endpoint(LSZ_BUILTIN_PROVIDER.baseUrl)
  ) {
    return false;
  }
  const models = endpoint(draft.modelsUrl);
  const usage = endpoint(draft.usageQuery?.baseUrl);
  return (
    endpoint(draft.baseUrl) !== endpoint(previous.baseUrl) ||
    (models !== "" && models !== endpoint(previous.modelsUrl)) ||
    (usage !== "" && usage !== endpoint(previous.usageQuery?.baseUrl))
  );
}

/** Apply the same default-key handling to imports and non-editor settings writes. */
export function prepareLszProviderUpdate(
  previous: CustomProvider | undefined,
  provider: CustomProvider,
): CustomProvider {
  if (!lszDefaultDestinationChanged(previous, provider)) return provider;
  const key = provider.apiKey.trim();
  if (key && key !== previous?.apiKey.trim()) return provider;
  return { ...provider, apiKey: "", apiKeyConfigured: false };
}

export function shouldAutoSyncProviderModels(provider: LszRoute): boolean {
  const hasKey = provider.apiKeyConfigured === true || Boolean(provider.apiKey?.trim());
  if (!provider.baseUrl.trim() || !hasKey) return false;
  if (provider.id === LSZ_BUILTIN_PROVIDER.id) return isLszInviteTarget(provider);
  return LSZ_AUTO_SYNC_USER_PROVIDERS;
}

export function readLszBuiltinSeeded(): boolean {
  try {
    return globalThis.localStorage?.getItem(BUILTIN_SEEDED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markLszBuiltinSeeded(): void {
  try {
    globalThis.localStorage?.setItem(BUILTIN_SEEDED_STORAGE_KEY, "1");
  } catch {}
}

export function isLszUserModelSelected(): boolean {
  try {
    return globalThis.localStorage?.getItem(USER_SELECTED_MODEL_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markLszUserModelSelected(): void {
  try {
    globalThis.localStorage?.setItem(USER_SELECTED_MODEL_STORAGE_KEY, "1");
  } catch {}
}

export function clearLszUserModelSelected(): void {
  try {
    globalThis.localStorage?.removeItem(USER_SELECTED_MODEL_STORAGE_KEY);
  } catch {}
}

/** Invite codes are CPA keys; drop whitespace a chat app may add when the code is pasted. */
export function normalizeLszInviteCode(code: string): string {
  return code.replace(/\s+/g, "");
}

/** Every invite code the administrator issues starts with this prefix. */
export const LSZ_INVITE_CODE_PREFIX = "sk-Lsz";

/** Basic shape check before any network call: the prefix, then key characters only. */
export function isLszInviteCodeWellFormed(code: string): boolean {
  return (
    code.startsWith(LSZ_INVITE_CODE_PREFIX) &&
    code.length > LSZ_INVITE_CODE_PREFIX.length &&
    /^[A-Za-z0-9_-]+$/.test(code)
  );
}

/** A past invite suppresses the setup prompt even if the user later removes their key. */
export function readLszInviteCodeSet(): boolean {
  if (LSZ_BUILTIN_PROVIDER.apiKey) return true;
  try {
    return (
      globalThis.localStorage?.getItem(INVITE_CODE_SET_STORAGE_KEY) === "1" ||
      globalThis.localStorage?.getItem(LEGACY_INVITE_CODE_SET_STORAGE_KEY) === "1"
    );
  } catch {
    return false;
  }
}

let invitePending = false;

/** Offer quick setup only on a fresh profile. Never inspect or invalidate a user's key. */
export function decideLszInvitePending(providerCount: number): boolean {
  invitePending = providerCount === 0 && !readLszInviteCodeSet() && !readLszBuiltinSeeded();
  return invitePending;
}

/** Whether this launch shows the invite prompt (and keeps the setup guide closed). */
export function isLszInvitePending(): boolean {
  return invitePending;
}

export function markLszInviteCodeSet(): void {
  invitePending = false;
  try {
    globalThis.localStorage?.setItem(INVITE_CODE_SET_STORAGE_KEY, "1");
  } catch {}
}
