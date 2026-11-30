import { Button } from "@liveagent/ui/components/ui/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@liveagent/ui/components/ui/dialog";
import { Input } from "@liveagent/ui/components/ui/input";
import { useLocale } from "@liveagent/ui/i18n/index";
import {
  isLszInviteCodeWellFormed,
  isLszInvitePending,
  LSZ_INVITE_CODE_PREFIX,
  markLszBuiltinSeeded,
  markLszInviteCodeSet,
  normalizeLszInviteCode,
} from "@liveagent/ui/lib/custom/lszCustomization";
import { type FormEvent, useState } from "react";
import type { AppSettings } from "../settings";
import { applyLszInviteCode, verifyLszInviteCode } from "./lszProviderSync";

/**
 * LszAgent: asks for the invite code (the user's own CPA key) until one is accepted, on fresh
 * installs and on profiles still using the built-in provider (see decideLszInvitePending).
 * "Later" hides it until the next launch.
 */
export function LszInviteCodeDialog({
  enabled,
  setSettings,
}: {
  enabled: boolean;
  setSettings: (updater: (prev: AppSettings) => AppSettings) => void;
}) {
  const { t } = useLocale();
  const [hidden, setHidden] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const normalized = normalizeLszInviteCode(code);
    if (!normalized) {
      setError(t("lszInvite.empty"));
      return;
    }
    if (!isLszInviteCodeWellFormed(normalized)) {
      setError(t("lszInvite.malformed").replace("{prefix}", LSZ_INVITE_CODE_PREFIX));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const models = await verifyLszInviteCode(normalized);
      setSettings((prev) => applyLszInviteCode(prev, normalized, models));
      markLszInviteCodeSet();
      markLszBuiltinSeeded();
      setCode("");
      setHidden(true);
    } catch {
      setError(t("lszInvite.invalid"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={enabled && !hidden && isLszInvitePending()}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) setHidden(true);
      }}
    >
      <DialogContent className="max-w-md">
        <form onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>{t("lszInvite.title")}</DialogTitle>
            <DialogDescription>{t("lszInvite.description")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-2">
            <Input
              autoFocus
              value={code}
              disabled={busy}
              placeholder={t("lszInvite.placeholder")}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setCode(event.target.value);
                if (error) setError("");
              }}
            />
            {error ? <p className="text-xs text-destructive">{error}</p> : null}
          </DialogBody>
          <DialogFooter>
            <DialogActions>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setHidden(true)}
              >
                {t("lszInvite.later")}
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? t("lszInvite.checking") : t("lszInvite.submit")}
              </Button>
            </DialogActions>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
