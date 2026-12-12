import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createDomTestEnv } from "../helpers/dom-test-env.mjs";

const iconSetMock = new Proxy({}, { get: () => () => null });

let discoveredModels = [];
let savedUpdates = [];
let storedKeys = {};
let backendProviders = [];
let saveOverride;

const env = await createDomTestEnv({
  mocks: {
    "@liveagent/ui/components/IconSet": iconSetMock,
    [fileURLToPath(new URL("../../../agent-ui/src/components/IconSet.tsx", import.meta.url))]:
      iconSetMock,
    "../kbrain/discoverProviderModels": {
      discoverProviderModels: async (input) => discoveredModels(input),
    },
    "./lszStoredKey": {
      readLszStoredApiKey: async (id) => {
        const value = storedKeys[id];
        if (value instanceof Error) throw value;
        return value ?? "";
      },
    },
    "../kbrain/providerSettings": {
      appProvidersFromKBrain: (doc) => doc.providers,
      loadKBrainProviderSettings: async () => ({ providers: backendProviders }),
      kBrainSettingsUpdateFromLegacyProviders: (_prev, next, selected) => ({
        defaultProvider: selected?.customProviderId ?? "",
        defaultModel: selected?.model ?? "",
        providers: next,
      }),
      saveKBrainProviderSettings: async (update) => {
        savedUpdates.push(update);
        if (saveOverride) return saveOverride(update);
        return {
          defaultProvider: update.defaultProvider || update.providers[0]?.id || "",
          defaultModel: update.defaultModel || update.providers[0]?.models?.[0]?.id || "",
          providers: update.providers,
        };
      },
    },
  },
});

const custom = env.loadModule("@liveagent/ui/lib/custom/lszCustomization.ts");
const sync = env.loadModule("src/lib/custom/lszProviderSync.ts");
const settingsMod = env.loadModule("src/lib/settings/index.ts");
const { ProviderCredentialRow } = env.loadModule(
  "@liveagent/ui/pages/settings/ProviderCredentialRow.tsx",
);

test("LszAgent brand and security switches are configured", () => {
  assert.equal(custom.LSZ_APP_NAME, "LszAgent");
  assert.equal(custom.LSZ_DISABLE_API_KEY_REVEAL, true);
  assert.equal(custom.LSZ_DISABLE_AUTO_UPDATE, false);
  assert.equal(custom.LSZ_AUTO_SHOW_RELEASE_ANNOUNCEMENT, false);
  assert.equal(custom.LSZ_BUILTIN_PROVIDER.baseUrl, "http://142.91.102.27:8317/v1");
});

test("UI text shows LszAgent, keeping the browser extension and data folder names", () => {
  const { lszBrandText } = env.loadModule("@liveagent/ui/i18n/lszBrandText.ts");
  assert.equal(lszBrandText("Welcome to LiveAgent"), "Welcome to LszAgent");
  assert.equal(lszBrandText("Requires the LiveAgent browser extension"), "Requires the LiveAgent browser extension");
  assert.equal(lszBrandText("a LiveAgent folder is created"), "a LiveAgent folder is created");
  assert.equal(lszBrandText("no brand here"), "no brand here");

  const { translations } = env.loadModule("src/i18n/config.ts");
  for (const locale of ["zh-CN", "en-US"]) {
    const table = translations[locale];
    assert.equal(table["app.name"], "LszAgent");
    assert.match(table["chat.welcome"], /LszAgent/);
    assert.match(table["settings.shortcutSummonDesc"], /LszAgent/);
    for (const [key, value] of Object.entries(table)) {
      const rest = value.replace(/LiveAgent\s?(?:浏览器扩展|browser extension|文件夹|folder)/g, "");
      assert.doesNotMatch(rest, /LiveAgent/, `${locale} ${key} still says LiveAgent`);
    }
  }
});

test("desktop sidebar brand shows the LszAgent name instead of a hard-coded LiveAgent", () => {
  const source = readFileSync(
    new URL("../../src/agent-ui-adapters/sidebarChrome.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, />LiveAgent</);
  assert.match(source, /\{LSZ_APP_NAME\}/);
});

test("the update announcement does not open by itself over the invite code prompt", () => {
  const source = readFileSync(new URL("../../src/App.tsx", import.meta.url), "utf8");
  assert.match(
    source,
    /useReleaseAnnouncementController\(\{\s*enabled: LSZ_AUTO_SHOW_RELEASE_ANNOUNCEMENT &&/,
  );
});

test("ProviderCredentialRow hides the eye reveal button and keeps input masked", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = env.createRoot(host);
  try {
    await env.act(async () =>
      root.render(
        env.React.createElement(ProviderCredentialRow, {
          viewModel: {
            apiKey: "••••••••",
            apiKeyIsRedactedDisplay: true,
            geminiApiPlatform: "aistudio",
            geminiApiPlatformIsLocked: false,
            providerType: "codex",
            requestFormat: "openai-responses",
            revealApiKeyError: null,
            revealingApiKey: false,
            selectGeminiApiPlatform: () => {},
            setApiKey: () => {},
            setRequestFormat: () => {},
            showApiKey: true,
            t: (key) => key,
            toggleShowApiKey: async () => {},
          },
        }),
      ),
    );
    const input = host.querySelector("#modal-apikey");
    assert.equal(input.type, "password", "input stays masked even if showApiKey were true");
    assert.equal(
      input.parentElement.querySelectorAll("button").length,
      0,
      "no eye toggle button is rendered inside the API key field",
    );
  } finally {
    await env.act(async () => root.unmount());
    host.remove();
  }
});

test("invite code creates the built-in provider, avoids forcing a default model, and syncs dynamic upstream models while preserving user providers", async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  savedUpdates = [];
  discoveredModels = () => [
    settingsMod.createProviderModelConfig("codex", "dynamic-model-a"),
    settingsMod.createProviderModelConfig("codex", "dynamic-model-b"),
  ];

  // 1. Fresh boot seeds lsz-builtin while keeping user's custom providers intact
  const userProvider = {
    id: "user-own-provider",
    name: "My Own Relay",
    type: "claude_code",
    baseUrl: "https://user-relay.example.com",
    isFullUrl: false,
    apiKey: "",
    apiKeyConfigured: true,
    models: [settingsMod.createProviderModelConfig("claude_code", "claude-sonnet-4-5")],
    activeModels: ["claude-sonnet-4-5"],
    reasoning: "off",
    promptCachingEnabled: true,
    nativeWebSearchEnabled: true,
    useSystemProxy: false,
    usageQuery: settingsMod.getDefaultUsageQueryConfig(),
  };

  // No key ships in source, so startup seeding leaves the profile alone until an invite code.
  const loaded = {
    document: { defaultProvider: "", defaultModel: "", providers: [userProvider] },
    providers: [userProvider],
  };
  assert.equal(custom.LSZ_BUILTIN_PROVIDER.apiKey, "");
  assert.equal(await sync.ensureLszBuiltinProviderSeeded(loaded), loaded);
  assert.deepEqual(savedUpdates, []);
  assert.equal(custom.readLszInviteCodeSet(), false);

  const discoveryInputs = [];
  const previousDiscovery = discoveredModels;
  discoveredModels = (input) => {
    discoveryInputs.push(input);
    return previousDiscovery(input);
  };
  const models = await sync.verifyLszInviteCode("sk-LszTeamMember1");
  assert.equal(discoveryInputs[0].apiKey, "sk-LszTeamMember1");
  assert.equal(discoveryInputs[0].baseUrl, custom.LSZ_BUILTIN_PROVIDER.baseUrl);
  const withInvite = sync.applyLszInviteCode(
    settingsMod.normalizeSettings({ ...settingsMod.getDefaultSettings(), customProviders: [userProvider] }),
    "sk-LszTeamMember1",
    models,
  );
  const seeded = { providers: withInvite.customProviders };
  assert.equal(seeded.providers.length, 2);
  assert.equal(seeded.providers[0].id, "lsz-builtin");
  assert.equal(seeded.providers[0].apiKey, "sk-LszTeamMember1");
  assert.equal(seeded.providers[1].id, "user-own-provider");

  // Even if K-brain filled defaultProvider/defaultModel alphabetically, no model is selected before user picks one
  assert.equal(
    sync.resolveLszEffectiveSelectedModel({
      customProviderId: "lsz-builtin",
      model: "dynamic-model-a",
    }),
    undefined,
  );

  // Once user explicitly chooses a model, their selection sticks
  sync.recordLszModelSelectionChange(undefined, {
    customProviderId: "lsz-builtin",
    model: "dynamic-model-b",
  });
  assert.deepEqual(
    sync.resolveLszEffectiveSelectedModel({
      customProviderId: "lsz-builtin",
      model: "dynamic-model-b",
    }),
    { customProviderId: "lsz-builtin", model: "dynamic-model-b" },
  );

  // 2. Periodic sync updates lsz-builtin when upstream rotates models (drops dynamic-model-b, adds dynamic-model-c)
  let currentSettings = settingsMod.normalizeSettings({
    ...settingsMod.getDefaultSettings(),
    customProviders: seeded.providers,
    selectedModel: { customProviderId: "lsz-builtin", model: "dynamic-model-b" },
  });
  const settingsRef = { current: currentSettings };
  const setSettings = (updater) => {
    currentSettings = settingsMod.normalizeSettings(updater(currentSettings));
    settingsRef.current = currentSettings;
  };

  discoveredModels = () => [
    settingsMod.createProviderModelConfig("codex", "dynamic-model-a"),
    settingsMod.createProviderModelConfig("codex", "dynamic-model-c"),
  ];
  await sync.syncUpstreamProviderModelsOnce(settingsRef, setSettings);

  const updatedBuiltin = currentSettings.customProviders.find((p) => p.id === "lsz-builtin");
  assert.deepEqual(updatedBuiltin.activeModels, ["dynamic-model-a", "dynamic-model-c"]);
  assert.equal(
    currentSettings.selectedModel,
    undefined,
    "removed upstream model clears stale selection cleanly",
  );
  assert.equal(
    currentSettings.customProviders.find((p) => p.id === "user-own-provider")?.activeModels[0],
    "claude-sonnet-4-5",
    "user-added provider remains untouched",
  );
});

test("model discovery discards a late result after the provider changes", async () => {
  const model = (id) => settingsMod.createProviderModelConfig("codex", id);
  const provider = {
    id: custom.LSZ_BUILTIN_PROVIDER.id,
    type: "codex",
    baseUrl: custom.LSZ_BUILTIN_PROVIDER.baseUrl,
    requestFormat: custom.LSZ_BUILTIN_PROVIDER.requestFormat,
    apiKeyConfigured: true,
    models: [model("old")],
    activeModels: ["old"],
  };
  for (const edit of [
    { baseUrl: "https://new.invalid" },
    { modelsUrl: "https://new.invalid/models" },
    { customHeaders: [{ key: "X-Tenant", value: "new" }] },
    { apiKey: "fixture-replacement" },
  ]) {
    const gate = Promise.withResolvers();
    discoveredModels = () => gate.promise;
    const ref = { current: settingsMod.normalizeSettings({ customProviders: [provider] }) };
    const task = sync.syncUpstreamProviderModelsOnce(ref, (update) => { ref.current = update(ref.current); });
    const edited = { ...ref.current.customProviders[0], ...edit, models: [model("current")] };
    const expected = { ...ref.current, customProviders: [edited] };
    ref.current = expected;
    gate.resolve([model("stale")]);
    await task;
    assert.equal(ref.current, expected, "stale discovery must not mutate settings");
  }
});

test("invite codes must start with sk-Lsz and contain only key characters", () => {
  const ok = custom.isLszInviteCodeWellFormed;
  assert.equal(custom.LSZ_INVITE_CODE_PREFIX, "sk-Lsz");
  assert.equal(ok("sk-LszAbc123_-x"), true);
  assert.equal(ok("sk-Lsz"), false, "prefix alone is not a code");
  assert.equal(ok("sk-lszabc"), false, "prefix is case-sensitive");
  assert.equal(ok("sk-Abc123"), false);
  assert.equal(ok("sk-Lsz abc"), false);
  assert.equal(custom.normalizeLszInviteCode(" sk-Lsz\nabc \t"), "sk-Lszabc");
});

test("a new invite code replaces the key of an existing built-in provider and keeps model choices", () => {
  const model = (id) => settingsMod.createProviderModelConfig("codex", id);
  const builtin = {
    id: custom.LSZ_BUILTIN_PROVIDER.id,
    name: "Default API",
    type: "codex",
    baseUrl: custom.LSZ_BUILTIN_PROVIDER.baseUrl,
    isFullUrl: false,
    apiKey: "",
    apiKeyConfigured: true,
    models: [model("a"), model("b")],
    activeModels: ["a"],
    reasoning: "off",
    promptCachingEnabled: true,
    nativeWebSearchEnabled: true,
    useSystemProxy: false,
    usageQuery: settingsMod.getDefaultUsageQueryConfig(),
  };
  const before = settingsMod.normalizeSettings({
    ...settingsMod.getDefaultSettings(),
    customProviders: [builtin],
  });
  const after = sync.applyLszInviteCode(before, "sk-LszNewCode", [model("a"), model("b"), model("c")]);
  assert.equal(after.customProviders.length, 1);
  const updated = after.customProviders[0];
  assert.equal(updated.apiKey, "sk-LszNewCode");
  assert.equal(updated.apiKeyConfigured, true);
  assert.deepEqual(updated.activeModels, ["a", "c"], "keeps the user's choice; new models start active");
});

test("an invite code that lists no models is refused", async () => {
  discoveredModels = () => [];
  await assert.rejects(sync.verifyLszInviteCode("sk-LszEmpty"), /no models/);
});

test("only fresh profiles and built-in provider users are asked for an invite code", () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(custom.decideLszInvitePending([]), true, "fresh install");
  assert.equal(custom.decideLszInvitePending(["lsz-builtin", "own"]), true, "upgrade from shared key");
  assert.equal(custom.decideLszInvitePending(["own"]), false, "own providers only");
  assert.equal(custom.isLszInvitePending(), false);
  custom.decideLszInvitePending([]);
  custom.markLszInviteCodeSet();
  assert.equal(custom.isLszInvitePending(), false, "entering a code ends the prompt");
  assert.equal(custom.decideLszInvitePending(["lsz-builtin"], true), false, "saved credential");
  assert.equal(custom.decideLszInvitePending(["lsz-builtin"], false), true, "credential was cleared");
  custom.markLszInviteCodeSet();
  assert.equal(custom.decideLszInvitePending([]), true, "profile reset despite stale localStorage");
});

test("a built-in provider that already stores a personal invite code is not asked again", async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const builtin = {
    id: "lsz-builtin",
    type: "codex",
    requestFormat: custom.LSZ_BUILTIN_PROVIDER.requestFormat,
    baseUrl: custom.LSZ_BUILTIN_PROVIDER.baseUrl,
    apiKey: "",
    apiKeyConfigured: true,
    models: [],
  };
  const launch = async () => {
    await sync.ensureLszBuiltinProviderSeeded({ document: {}, providers: [builtin] });
    return custom.isLszInvitePending();
  };

  storedKeys = { "lsz-builtin": "sk-OldSharedKey123" };
  assert.equal(await launch(), true, "the old shared key still asks");
  storedKeys = { "lsz-builtin": new Error("backend unavailable") };
  assert.equal(await launch(), true, "an unreadable key still asks");
  storedKeys = {};
  assert.equal(await launch(), true, "an empty key still asks");

  storedKeys = { "lsz-builtin": " sk-LszPersonal42 " };
  assert.equal(await launch(), false, "a stored personal code is accepted");
  storedKeys = {};
  assert.equal(await launch(), false, "and it stays done on the next launch");
  storedKeys = {};
});

function makeInvite() {
  return custom.LSZ_INVITE_CODE_PREFIX + crypto.randomUUID();
}

function readyProvider() {
  const models = [settingsMod.createProviderModelConfig("codex", "first")];
  const base = settingsMod.normalizeSettings(settingsMod.getDefaultSettings());
  const created = sync.applyLszInviteCode(base, makeInvite(), models);
  return { ...created.customProviders[0], apiKey: "", apiKeyConfigured: true };
}

test("draft verification uses the original built-in endpoint without stored routing options", async () => {
  const models = readyProvider().models;
  discoveredModels = (input) => {
    assert.equal(input.baseUrl, custom.LSZ_BUILTIN_PROVIDER.baseUrl);
    assert.equal(input.providerId, undefined);
    assert.equal(input.modelsUrl, undefined);
    assert.equal(input.customHeaders, undefined);
    return models;
  };
  assert.equal(await sync.verifyLszInviteCode(makeInvite()), models);
});

test("startup leaves the built-in endpoint and same-address user providers unchanged", async () => {
  const builtin = readyProvider();
  const own = { ...builtin, id: "personal" };
  const input = { document: { providers: [own, builtin] }, providers: [own, builtin] };
  savedUpdates = [];
  const result = await sync.ensureLszBuiltinProviderSeeded(input);
  assert.equal(result, input);
  assert.equal(result.providers[1].baseUrl, "http://142.91.102.27:8317/v1");
  assert.equal(custom.shouldAutoSyncProviderModels(builtin), true);
  assert.equal(custom.shouldAutoSyncProviderModels(own), false);
  assert.equal(savedUpdates.length, 0);
});

test("mismatched invite routes in either settings snapshot prevent a write", async () => {
  const builtin = readyProvider();
  const ref = { current: { ...settingsMod.getDefaultSettings(), customProviders: [builtin] } };
  savedUpdates = [];
  try {
    for (const edit of [
      { baseUrl: "https://other.invalid" },
      { baseUrl: "http://other.invalid/v1" },
      { type: "gemini" },
      { requestFormat: "openai-chat" },
      { isFullUrl: true },
      { modelsUrl: "https://other.invalid/models" },
      { customHeaders: [{ key: "X-Scope", value: "other" }] },
      { useSystemProxy: true },
      { usageQuery: { enabled: true } },
      { usageQuery: { baseUrl: "https://other.invalid/usage" } },
    ]) {
      const changed = { ...builtin, ...edit };
      assert.equal(custom.shouldAutoSyncProviderModels(changed), false);
      const settings = { ...ref.current, customProviders: [changed] };
      assert.throws(() => sync.applyLszInviteCode(settings, makeInvite(), builtin.models), sync.LszInviteTargetError);
      backendProviders = [changed];
      await assert.rejects(sync.persistLszInvite(ref, makeInvite(), builtin.models), sync.LszInviteTargetError);
    }
    backendProviders = [builtin, builtin];
    await assert.rejects(sync.persistLszInvite(ref, makeInvite(), builtin.models), sync.LszInviteTargetError);
    assert.equal(savedUpdates.length, 0);
  } finally {
    backendProviders = [];
  }
});

test("save failures and a concurrent route edit never publish an optimistic invite", async () => {
  const builtin = readyProvider();
  const own = { ...builtin, id: "mine" };
  const modelList = builtin.models;
  const initial = { ...settingsMod.getDefaultSettings(), customProviders: [own, builtin] };
  const ref = { current: initial };
  backendProviders = [own, builtin];
  savedUpdates = [];
  try {
    saveOverride = async () => { throw new Error("offline"); };
    await assert.rejects(sync.persistLszInvite(ref, makeInvite(), modelList), /offline/);
    saveOverride = async () => ({ providers: [{ ...builtin, apiKeyConfigured: false }] });
    await assert.rejects(sync.persistLszInvite(ref, makeInvite(), modelList), /persisted/);
    assert.equal(ref.current, initial);
    saveOverride = async () => {
      ref.current = { ...initial, customProviders: [own, { ...builtin, baseUrl: "https://other.invalid" }] };
      return { providers: [own, builtin] };
    };
    await assert.rejects(sync.persistLszInvite(ref, makeInvite(), modelList), sync.LszInviteTargetError);
    assert.equal(ref.current.customProviders[1].baseUrl, "https://other.invalid");

    ref.current = initial;
    saveOverride = async () => ({ providers: [own, builtin] });
    const saved = await sync.persistLszInvite(ref, makeInvite(), modelList);
    assert.equal(saved.customProviders[1].apiKey, "");
    assert.equal(saved.customProviders[1].apiKeyConfigured, true);
    assert.deepEqual(saved.customProviders[0], own);
    for (const update of savedUpdates) {
      assert.deepEqual(Object.keys(update), ["providers"]);
      assert.deepEqual(update.providers.map((p) => p.id), [builtin.id]);
    }
  } finally {
    backendProviders = [];
    saveOverride = undefined;
    savedUpdates = [];
  }
});

test("ordinary settings writes do not move a stored invite to a different route", () => {
  const api = env.loadModule("src/lib/kbrain/providerSettings.ts");
  const builtin = readyProvider();
  const fromBackend = api.customProviderFromKBrain({
    ...builtin, requestFormat: undefined, api: "openai-responses",
  });
  assert.equal(custom.isLszInviteTarget(fromBackend), true);
  const write = (p) => api.kBrainSettingsUpdateFromLegacyProviders([fromBackend], [p]).providers[0];
  const edit = { ...fromBackend, baseUrl: "https://other.invalid" };
  assert.throws(() => write(edit), /Clear/);
  assert.throws(() => write({ ...edit, apiKeyConfigured: undefined }), /Clear/);
  assert.throws(() => write({ ...edit, apiKey: makeInvite() }), /Clear/);
  assert.equal(write({ ...edit, apiKeyConfigured: false }).clearApiKey, true);
  const saved = write(fromBackend);
  assert.equal(saved.baseUrl, custom.LSZ_BUILTIN_PROVIDER.baseUrl);
  assert.equal("apiKey" in saved || "clearApiKey" in saved, false);
});
