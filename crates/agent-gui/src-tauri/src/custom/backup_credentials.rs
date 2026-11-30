use serde_json::Value;

// Snapshot metadata consumed on restore, never persisted into live provider settings.
const OMITTED: &str = "_lszCredentialsOmitted";
const PROVIDER_FIELDS: &[&str] = &[
    "apiKey",
    "customHeaders",
    "headers",
    "extraHeaders",
    "apiKeyConfigured",
];
const USAGE_FIELDS: &[&str] = &[
    "apiKey",
    "accessToken",
    "secretAccessKey",
    "customHeaders",
    "headers",
    "apiKeyConfigured",
    "accessTokenConfigured",
    "secretAccessKeyConfigured",
    "script",
    "scripts",
];

fn remove_fields(record: &mut Value, fields: &[&str]) {
    if let Some(map) = record.as_object_mut() {
        for field in fields {
            map.remove(*field);
        }
    }
}

fn restore_fields(record: &mut Value, local: &Value, fields: &[&str]) {
    if let Some(map) = record.as_object_mut() {
        for field in fields {
            if let Some(value) = local.get(*field) {
                map.insert((*field).to_owned(), value.clone());
            }
        }
    }
}

fn scrub_provider(record: &mut Value) {
    remove_fields(record, PROVIDER_FIELDS);
    if let Some(usage) = record.get_mut("usageQuery") {
        remove_fields(usage, USAGE_FIELDS);
    }
}

pub(crate) fn portable_providers(mut providers: Value) -> Value {
    if let Some(items) = providers.as_array_mut() {
        for item in items.iter_mut().filter(|item| item.is_object()) {
            scrub_provider(item);
            item[OMITTED] = Value::Bool(true);
        }
    }
    providers
}

pub(crate) fn restore_providers(providers: &mut Value, local: Option<&Value>) {
    let Some(items) = providers.as_array_mut() else {
        return;
    };
    for item in items {
        let Some(map) = item.as_object_mut() else {
            continue;
        };
        if map.remove(OMITTED) != Some(Value::Bool(true)) {
            continue;
        }
        scrub_provider(item);
        let Some(id) = item.get("id").and_then(Value::as_str) else {
            continue;
        };
        let Some(saved) = local.and_then(Value::as_array).and_then(|records| {
            records
                .iter()
                .find(|p| p.get("id").and_then(Value::as_str) == Some(id))
        }) else {
            continue;
        };
        // Do not attach local credentials to a new backend, discovery endpoint or usage script.
        let mut public_saved = saved.clone();
        scrub_provider(&mut public_saved);
        let mut public_incoming = item.clone();
        let display_fields = ["name", "models", "activeModels", "modelOrder"];
        remove_fields(&mut public_saved, &display_fields);
        remove_fields(&mut public_incoming, &display_fields);
        if public_saved != public_incoming {
            continue;
        }
        restore_fields(item, saved, PROVIDER_FIELDS);
        if let (Some(usage), Some(saved_usage)) =
            (item.get_mut("usageQuery"), saved.get("usageQuery"))
        {
            restore_fields(usage, saved_usage, USAGE_FIELDS);
        }
    }
}

pub(crate) fn portable_stt(mut stt: Value, secret_fields: &[&str]) -> Value {
    if let Some(providers) = stt.get_mut("providers").and_then(Value::as_object_mut) {
        for provider in providers.values_mut().filter(|p| p.is_object()) {
            remove_fields(provider, secret_fields);
            remove_fields(provider, &["configured", "clearSecrets"]);
            provider[OMITTED] = Value::Bool(true);
        }
    }
    stt
}

pub(crate) fn prepare_stt_restore(stt: &mut Value, local: Option<&Value>, secret_fields: &[&str]) {
    let Some(providers) = stt.get_mut("providers").and_then(Value::as_object_mut) else {
        return;
    };
    for (id, provider) in providers {
        let Some(fields) = provider.as_object_mut() else {
            continue;
        };
        if fields.remove(OMITTED) != Some(Value::Bool(true)) {
            continue;
        }
        remove_fields(provider, secret_fields);
        let saved = local
            .and_then(|s| s.get("providers"))
            .and_then(|p| p.get(id));
        // save_stt preserves missing credentials by default. Only allow this for the same
        // destination and account, even if an imported file retained the provider ID.
        let same_account = saved.is_some_and(|old| {
            [
                "id",
                "websocketUrl",
                "appId",
                "baiduAppId",
                "cluster",
                "resourceId",
            ]
            .iter()
            .all(|key| old.get(*key) == provider.get(*key))
        });
        provider["clearSecrets"] = Value::Bool(!same_account);
    }
}

#[cfg(test)]
mod settings_backup_credentials_tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn portable_export_omits_credentials_and_only_reuses_them_at_the_same_destination() {
        let source = json!([{"id":"one","baseUrl":"https://one.invalid","apiKey":"fixture-secret",
            "customHeaders":[{"key":"Authorization","value":"fixture-secret"}],
            "usageQuery":{"baseUrl":"https://usage.invalid","accessToken":"fixture-secret","script":"fixture-secret"}}]);
        let public = portable_providers(source.clone());
        assert!(!public.to_string().contains("fixture-secret"));
        let mut restored = public.clone();
        restore_providers(&mut restored, Some(&source));
        assert_eq!(restored, source);
        for field in ["baseUrl", "modelsUrl"] {
            let mut moved = public.clone();
            moved[0][field] = json!("https://different.invalid");
            restore_providers(&mut moved, Some(&source));
            assert!(!moved.to_string().contains("fixture-secret"));
        }
        let mut clean = public;
        restore_providers(&mut clean, None);
        assert!(clean[0].get(OMITTED).is_none());
        assert!(clean[0].get("apiKey").is_none());
        let mut legacy = source.clone();
        restore_providers(&mut legacy, None);
        assert_eq!(legacy, source);
    }

    #[test]
    fn stt_secrets_stay_on_the_device_and_are_not_reused_after_endpoint_changes() {
        let fields = [
            "apiKey",
            "secretId",
            "secretKey",
            "accessToken",
            "baiduApiKey",
        ];
        let mut local = json!({"provider":"voice","providers":{"voice":{"id":"voice","websocketUrl":"wss://voice.invalid"}}});
        for field in fields {
            local["providers"]["voice"][field] = json!("fixture-voice-secret");
        }
        let public = portable_stt(local.clone(), &fields);
        assert!(!public.to_string().contains("fixture-voice-secret"));
        let mut restored = public.clone();
        prepare_stt_restore(&mut restored, Some(&local), &fields);
        assert_eq!(restored["providers"]["voice"]["clearSecrets"], false);
        let mut moved = public;
        moved["providers"]["voice"]["websocketUrl"] = json!("wss://other.invalid");
        prepare_stt_restore(&mut moved, Some(&local), &fields);
        assert_eq!(moved["providers"]["voice"]["clearSecrets"], true);
        let mut legacy = local.clone();
        prepare_stt_restore(&mut legacy, None, &fields);
        assert_eq!(legacy, local);
    }
}
