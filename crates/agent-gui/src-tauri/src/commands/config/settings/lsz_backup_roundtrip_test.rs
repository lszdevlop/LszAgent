#[test]
fn portable_backup_round_trip_keeps_secrets_on_their_own_device() {
    let mut source = open_memory_db();
    let mut target = open_memory_db();
    for (conn, key) in [
        (&mut source, "fixture-source-secret"),
        (&mut target, "fixture-target-secret"),
    ] {
        save_providers(
            conn,
            json!([{
                "id": "provider", "type":"codex", "baseUrl":"https://provider.invalid",
                "apiKey":key, "usageQuery":{"accessToken":key}
            }]),
        )
        .unwrap();
        save_stt(
            conn,
            json!({
                "provider":"aliyun_dashscope",
                "providers":{"aliyun_dashscope":{"id":"aliyun_dashscope","model":"model",
                    "websocketUrl":"wss://voice.invalid","apiKey":key}}
            }),
        )
        .unwrap();
    }
    let snapshot = collect_backup_snapshot(&source).unwrap();
    let document = serialize_backup_document(&snapshot, &build_backup_manifest(&snapshot)).unwrap();
    assert!(!document.contains("fixture-source-secret"));
    let (parsed, _) = parse_backup_document(&document).unwrap();
    apply_backup_snapshot_to_db(&mut target, &parsed).unwrap();
    let stt = load_stt_raw(&target).unwrap().unwrap();
    assert_eq!(
        stt["providers"]["aliyun_dashscope"]["apiKey"],
        "fixture-target-secret"
    );
    let providers = load_providers(&target).unwrap().unwrap();
    assert_eq!(providers[0]["apiKey"], "fixture-target-secret");
    assert_eq!(
        providers[0]["usageQuery"]["accessToken"],
        "fixture-target-secret"
    );
    assert!(!providers.to_string().contains("_lszCredentialsOmitted"));
}
