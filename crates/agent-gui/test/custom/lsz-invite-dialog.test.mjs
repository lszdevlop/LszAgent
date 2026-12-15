import assert from "node:assert/strict";
import test from "node:test";
import { createDomTestEnv } from "../helpers/dom-test-env.mjs";

test("invite dialog waits for persistence, stays masked on failure and can retry", async () => {
  class LszInviteTargetError extends Error {}
  const pass = ({ children }) => children;
  const ui = await createDomTestEnv({
    mocks: {
      "@liveagent/ui/components/ui/dialog": {
        Dialog: ({ open, children }) => open ? children : null,
        DialogActions: pass, DialogBody: pass, DialogContent: pass, DialogDescription: pass,
        DialogFooter: pass, DialogHeader: pass, DialogTitle: pass,
      },
      "@liveagent/ui/components/ui/input": { Input: "input" },
      "@liveagent/ui/components/ui/button": { Button: "button" },
      "@liveagent/ui/i18n/index": { useLocale: () => ({ t: (key) => key }) },
      "./lszProviderSync": {
        LszInviteTargetError,
        verifyLszInviteCode: async () => [{ id: "test" }],
      },
    },
  });
  const custom = ui.loadModule("@liveagent/ui/lib/custom/lszCustomization.ts");
  const { LszInviteCodeDialog } = ui.loadModule("src/lib/custom/LszInviteCodeDialog.tsx");
  const host = document.body.appendChild(document.createElement("div"));
  const root = ui.createRoot(host);
  const storage = new Map();
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  try {
    const render = (key, saveInvite) => ui.act(async () =>
      root.render(ui.React.createElement(LszInviteCodeDialog, { key, enabled: true, saveInvite })));
    custom.decideLszInvitePending(1);
    await render("configured", async () => assert.fail("must not overwrite manual setup"));
    assert.equal(host.querySelector("form"), null);
    custom.decideLszInvitePending(0);
    await render("later", async () => assert.fail("no save on Later"));
    await ui.act(async () => host.querySelector('button[type="button"]').click());
    assert.equal(custom.readLszInviteCodeSet(), false);
    assert.equal(host.querySelector("form"), null);
    assert.equal(custom.decideLszInvitePending(0), true);
    const save = Promise.withResolvers();
    let calls = 0;
    const saveInvite = async () => { if (++calls === 1) await save.promise; };
    const fill = () => ui.act(async () => {
      const input = host.querySelector("input");
      assert.equal(input.type, "password");
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(input, custom.LSZ_INVITE_CODE_PREFIX + crypto.randomUUID());
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
    const submit = () => ui.act(async () => {
      host.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
    });
    await render("changed", async () => { throw new LszInviteTargetError(); });
    await fill();
    await submit();
    assert.equal(host.querySelector("form"), null);
    assert.equal(custom.readLszInviteCodeSet(), false);
    custom.decideLszInvitePending(0);
    await render("fresh", saveInvite);
    await fill();
    const input = host.querySelector("input");
    await submit();
    assert.equal(calls, 1);
    assert.equal(input.disabled, true);
    assert.equal(custom.readLszInviteCodeSet(), false);
    await ui.act(async () => save.reject(new Error("offline")));
    assert.equal(input.disabled, false);
    assert.equal(custom.readLszInviteCodeSet(), false);
    assert.match(host.textContent, /lszInvite.saveFailed/);
    await submit();
    assert.equal(calls, 2);
    assert.equal(custom.readLszInviteCodeSet(), true);
    assert.equal(host.querySelector("form"), null);
    custom.decideLszInvitePending(0);
    await render("restart", saveInvite);
    assert.equal(host.querySelector("form"), null);
  } finally {
    await ui.act(async () => root.unmount());
    host.remove();
    ui.cleanup();
  }
});
