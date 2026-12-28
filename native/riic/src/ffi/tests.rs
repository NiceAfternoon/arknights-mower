use super::*;
use serde_json::json;

fn send(session: &mut Session, op: u32, bytes: &[u8]) -> Value {
    // Keep the Rust-owned allocation live while writing input and parsing the reply.
    unsafe {
        let input = riic_prepare(session, bytes.len());
        assert!(!input.is_null());
        ptr::copy_nonoverlapping(bytes.as_ptr(), input, bytes.len());
        let len = riic_execute(session, op);
        assert!(len > 0);
        serde_json::from_slice(std::slice::from_raw_parts(riic_output(session), len)).unwrap()
    }
}

#[test]
fn malformed_requests_leave_the_catalog_available() {
    let mut session = Session::default();
    assert!(send(&mut session, 1, b"{}")["error"].is_string());
    assert_eq!(send(&mut session, 0, b""), json!({"result":null}));
    assert!(send(&mut session, 0, b"")["error"].is_string());
    for request in [
        &b"\xff"[..],
        br#"{"op":"release","handle":1}"#,
        br#"{"op":"simulate","input":{"handle":1,"settings":{}}}"#,
        br#"{"op":"simulate_seeds","handle":1,"seeds":[4294967296]}"#,
        br#"{"op":"simulate_batch","inputs":[],"detail":"unknown"}"#,
    ] {
        assert!(send(&mut session, 1, request)["error"].is_string());
    }
    let error = send(
        &mut session,
        1,
        br#"{"op":"simulate","input":{"handle":1}}"#,
    );
    assert!(error["error"].as_str().unwrap().contains("已释放"));
    for request in [
        &br#"{"op":"release","handle":1}"#[..],
        br#"{"op":"simulate","input":{"handle":1},"detail":"score"}"#,
        br#"{"op":"simulate_batch","inputs":[],"detail":"full"}"#,
    ] {
        for op in [2, 3] {
            let reply = send(&mut session, op, request);
            assert_eq!(reply["error"], "分段传输只支持单次完整演算");
        }
    }
}

fn session_with_plan() -> Session {
    let mut session = Session::default();
    send(&mut session, 0, b"");
    let input = json!({
        "op":"compile",
        "plan":{"plan1":{
            "room_1_1":{"name":"贸易站","plans":[{"agent":"芬","replacement":["香草"]}]},
            "room_3_1":{"name":"发电站","plans":[]},
            "room_3_2":{"name":"发电站","plans":[]},
            "room_3_3":{"name":"发电站","plans":[]},
            "dormitory_1":{"plans":[{"agent":"Free"}]}
        }},
        "settings":{"operatorMode":"maximum","warmupDays":0,"sampleDays":1,
            "expectationMode":false,"weightMode":"custom","seed":0}
    });
    assert_eq!(
        send(&mut session, 1, input.to_string().as_bytes())["result"],
        1
    );
    session
}

#[test]
fn full_json_batches_match_single_replies_across_waves() {
    let mut session = session_with_plan();
    let single = send(
        &mut session,
        1,
        br#"{"op":"simulate","input":{"handle":1}}"#,
    );
    assert_eq!(single["result"]["success"], true);
    let empty = send(
        &mut session,
        1,
        br#"{"op":"simulate_batch","inputs":[],"detail":"full"}"#,
    );
    assert_eq!(empty, json!({"result":[]}));
    for request in [
        json!({"op":"simulate_batch","inputs":[{"handle":1},{"handle":1},{"handle":1}],
            "detail":"full","workers":2}),
        json!({"op":"simulate_seeds","handle":1,"seeds":[0,0,0],"detail":"full","workers":1}),
    ] {
        let result = send(&mut session, 1, request.to_string().as_bytes());
        let entries = result["result"].as_array().unwrap();
        assert_eq!(entries.len(), 3);
        assert!(entries.iter().all(|entry| entry == &single["result"]));
    }
}

#[test]
fn invalid_buffer_sizes_do_not_reuse_previous_input() {
    unsafe {
        let session = riic_new();
        assert!(!riic_prepare(session, 0).is_null());
        assert!(riic_prepare(session, usize::MAX).is_null());
        assert_eq!(riic_execute(session, 0), 0);
        riic_free(session);
        assert!(riic_prepare(ptr::null_mut(), 3).is_null());
        assert!(riic_output(ptr::null()).is_null());
        assert_eq!(riic_execute(ptr::null_mut(), 0), 0);
        riic_free(ptr::null_mut());
    }
}

fn sample() -> crate::Recorded {
    crate::Recorded {
        production: Default::default(),
        timeline: Default::default(),
        metadata: json!({"success":true,"simulationReport":{"compactSegments":{
            "positions":[[{},{}]], "operators":["甲","乙"], "rooms":["central"]
        }}}),
        columns: crate::engine::record::Columns {
            positions: None,
            times: vec![0., 1., 1., 2.],
            indexes: vec![0, 0],
            widths: vec![1, 2],
            moods: vec![-0., 24., 1.25],
            efficiency: vec![20., 30.],
        },
    }
}

#[test]
fn recorded_packet_preserves_column_order_and_signed_zero() {
    let mut bytes = vec![255; 91];
    recorded::write(&mut bytes, sample(), PacketFormat::Columns).unwrap();
    assert_eq!(&bytes[..8], b"RIICTBL1");
    let counts: Vec<_> = bytes[8..32]
        .chunks_exact(4)
        .map(|x| u32::from_le_bytes(x.try_into().unwrap()))
        .collect();
    assert_eq!(&counts[1..], [4, 2, 2, 3, 2]);
    let start = 32 + counts[0] as usize;
    let reply: Value = serde_json::from_slice(&bytes[32..start]).unwrap();
    assert_eq!(reply["result"], sample().metadata);
    let mut expected = Vec::new();
    for n in [0f64, 1., 1., 2.] {
        expected.extend(n.to_le_bytes());
    }
    for n in [0u32, 0, 1, 2] {
        expected.extend(n.to_le_bytes());
    }
    for n in [-0f64, 24., 1.25, 20., 30.] {
        expected.extend(n.to_le_bytes());
    }
    assert_eq!(&bytes[start..], expected);
}

#[test]
fn malformed_columns_do_not_form_a_successful_report() {
    for modify in [
        (|r: &mut crate::Recorded| r.columns.times.clear()) as fn(&mut crate::Recorded),
        |r| r.columns.indexes[0] = 1,
        |r| r.columns.widths[1] = 1,
        |r| r.columns.widths[0] = 3,
        |r| r.columns.moods[0] = f64::NAN,
        |r| r.columns.efficiency.clear(),
    ] {
        let mut data = sample();
        modify(&mut data);
        assert!(recorded::write(&mut Vec::new(), data, PacketFormat::Columns).is_err());
    }
}

fn binary_reply(session: &mut Session, operation: u32, magic: &[u8; 8]) -> (Value, Vec<u8>) {
    session.bytes = br#"{"op":"simulate","input":{"handle":1}}"#.to_vec();
    session.execute(operation).unwrap();
    let bytes = &session.bytes;
    assert_eq!(&bytes[..8], magic);
    let start = 32 + u32::from_le_bytes(bytes[8..12].try_into().unwrap()) as usize;
    let reply: Value = serde_json::from_slice(&bytes[32..start]).unwrap();
    let mut numeric = bytes[12..32].to_vec();
    numeric.extend_from_slice(&bytes[start..]);
    (reply["result"].clone(), numeric)
}

#[test]
fn packet_versions_only_change_metadata_and_keep_the_json_contract() {
    assert_eq!(riic_report_version(), 1);
    assert_eq!(riic_packed_report_version(), 2);
    let mut session = session_with_plan();
    let (legacy, columns) = binary_reply(&mut session, 2, b"RIICTBL1");
    let (packed, current) = binary_reply(&mut session, 3, b"RIICTBL2");
    assert_eq!(columns, current);
    let input = br#"{"op":"simulate","input":{"handle":1}}"#;
    let mut full = send(&mut session, 1, input)["result"].take();
    let segments = full["simulationReport"]["compactSegments"]
        .as_object_mut()
        .unwrap();
    for name in ["times", "indexes", "widths", "moods", "efficiency"] {
        assert!(segments.shift_remove(name).is_some());
    }
    assert_eq!(legacy, full);
    let report = &packed["simulationReport"];
    let positions = &report["compactSegments"]["positions"];
    assert_eq!(
        positions["slots"].as_array().unwrap().len(),
        crate::model::SLOTS
    );
    let work = positions["rows"][0][0].as_array().unwrap();
    assert!(!work.is_empty());
    for cell in work {
        let n = cell.as_u64().unwrap() as usize;
        let key = positions["slots"][n % crate::model::SLOTS]
            .as_str()
            .unwrap();
        assert_eq!(
            positions["operators"][n / crate::model::SLOTS],
            full["simulationReport"]["compactSegments"]["positions"][0][0][key]
        );
    }
    let production = &report["production"];
    let count = production["events"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|e| e.is_array())
        .count();
    assert!(count > 0);
    assert_eq!(production["ledger"]["entries"][1], count);
    assert_eq!(
        full["simulationReport"]["production"]["ledger"]["entries"]
            .as_array()
            .unwrap()
            .len(),
        count
    );
    assert!(packed["timelineData"]["intervalTemplates"].is_array());
    assert!(legacy["timelineData"].get("intervalTemplates").is_none());
    assert_eq!(legacy["summary"], packed["summary"]);
}
