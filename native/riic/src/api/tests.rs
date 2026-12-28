use super::*;
use serde_json::json;
use std::sync::atomic::{AtomicUsize, Ordering};

fn document() -> Value {
    json!({"plan1":{
        "room_1_1":{"name":"贸易站","plans":[{"agent":"芬","replacement":["香草"]}]},
        "room_3_1":{"name":"发电站","plans":[]},
        "room_3_2":{"name":"发电站","plans":[]},
        "room_3_3":{"name":"发电站","plans":[]},
        "dormitory_1":{"plans":[{"agent":"Free"}]}
    }})
}

fn sampling() -> Value {
    json!({
        "operatorMode":"maximum","warmupDays":0,"sampleDays":1,
        "expectationMode":false,"weightMode":"custom"
    })
}

#[test]
fn plans_require_the_same_income_sources_as_the_worker() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings.as_object_mut().unwrap().shift_remove("weightMode");
    assert_eq!(
        engine.compile(document(), settings).err().unwrap(),
        "产出权重来源无效"
    );
    let mut settings = sampling();
    settings["finiteInventory"] = true.into();
    assert_eq!(
        engine.compile(document(), settings).err().unwrap(),
        "库存来源无效"
    );
    let mut settings = sampling();
    settings["seed"] = Value::Null;
    assert!(engine.compile(document(), settings).is_err());
}

#[test]
fn production_rules_are_shared_but_order_streams_belong_to_each_sample() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let plan = engine.compile(document(), sampling()).unwrap();
    let first = Simulation::new_seeded(plan.clone(), Detail::Score, Some(12)).unwrap();
    let second = Simulation::new_seeded(plan.clone(), Detail::Score, Some(13)).unwrap();
    assert_eq!(first.production.seed(), Some(12));
    assert_eq!(second.production.seed(), Some(13));
    assert_eq!(plan.production.seed, None);
    assert!(Arc::ptr_eq(
        &first.plan.game.book().trade,
        &second.plan.game.book().trade
    ));
}

#[test]
fn idle_only_inventory_uses_catalog_staff_but_clues_require_an_observed_stage() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["operatorMode"] = "custom".into();
    settings["operatorText"] = "香草,0,1".into();
    settings["seed"] = 1.into();
    let plan = engine.compile(document(), settings.clone()).unwrap();
    let result = engine.simulate(plan, Detail::Full).unwrap();
    assert_eq!(result["success"], true);
    let mut missing = document();
    missing["plan1"]["meeting"] = json!({
        "plans":[{"agent":"令","replacement":["豆苗"]}]
    });
    let plan = engine.compile(missing, settings).unwrap();
    for detail in [Detail::Score, Detail::Full] {
        let result = engine.simulate(plan.clone(), detail).unwrap();
        assert_eq!(result["success"], false);
        assert_eq!(result["error"], "缺少会客室干员练度：char_2023_ling");
        assert!(
            result["diagnostics"]
                .as_array()
                .unwrap()
                .iter()
                .all(|d| d["code"] != "BACKUP_EXECUTION_FAILED")
        );
    }
}

#[test]
fn legacy_sampling_and_integral_json_days_match_the_explicit_options() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["seed"] = 42.into();
    let explicit = engine.compile(document(), settings.clone()).unwrap();
    settings
        .as_object_mut()
        .unwrap()
        .shift_remove("expectationMode");
    settings["sampleDays"] = json!(1.0);
    settings["warmupDays"] = json!(-0.0);
    let implicit = engine.compile(document(), settings.clone()).unwrap();
    assert!(!implicit.theoretical);
    assert_eq!(
        engine.simulate(implicit, Detail::Full).unwrap(),
        engine.simulate(explicit, Detail::Full).unwrap()
    );
    settings.as_object_mut().unwrap().shift_remove("seed");
    settings["expectationMode"] = Value::Null;
    let default = engine.compile(document(), settings.clone()).unwrap();
    assert!(default.theoretical);
    settings["sampleDays"] = json!(1.5);
    assert!(engine.compile(document(), settings).is_err());
}

#[test]
fn missing_manual_inventory_does_not_emit_a_finite_stock_diagnostic() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["seed"] = 0.into();
    settings["finiteInventory"] = true.into();
    settings["inventorySource"] = "manual".into();
    for finite in [false, true] {
        if finite {
            settings["initialInventory"] = json!({});
        }
        let plan = engine.compile(document(), settings.clone()).unwrap();
        let full = engine.simulate(plan, Detail::Full).unwrap();
        let report = &full["simulationReport"];
        assert_eq!(
            report["production"]["assumptions"]["inventoryMode"],
            if finite { "finite" } else { "unlimited" }
        );
        assert_eq!(
            report["diagnostics"]
                .as_array()
                .unwrap()
                .iter()
                .any(|d| d["code"] == "FINITE_INVENTORY_MODEL"),
            finite
        );
    }
}

#[test]
fn each_job_runs_once_and_errors_keep_their_positions() {
    for workers in [0, 1, 3, usize::MAX] {
        let counts = [const { AtomicUsize::new(0) }; 12];
        let results = ordered_map(counts.len(), workers, |i| {
            counts[i].fetch_add(1, Ordering::Relaxed);
            if i % 3 == 0 { Err(i) } else { Ok(i) }
        });
        for (i, count) in counts.iter().enumerate() {
            assert_eq!(count.load(Ordering::Relaxed), 1);
            assert_eq!(results[i], if i % 3 == 0 { Err(i) } else { Ok(i) });
        }
    }
}

#[test]
fn seeded_runs_match_individually_compiled_plans_and_keep_the_input_unchanged() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["seed"] = 42.into();
    let plan = engine.compile(document(), settings.clone()).unwrap();
    let seeds = [u32::MAX, 0, u32::MAX];
    let results = engine.simulate_seeds(&plan, &seeds, Detail::Score, 3);
    let mut inputs = Vec::new();
    for seed in seeds {
        let mut input = settings.clone();
        input["seed"] = seed.into();
        let other = engine.compile(document(), input).unwrap();
        assert!(Arc::ptr_eq(&other.game, &plan.game));
        inputs.push(other);
    }
    assert_eq!(results.len(), seeds.len());
    assert_eq!(results, engine.simulate_batch(&inputs, Detail::Score, 1));
    assert_eq!(results[0], results[2]);
    assert_ne!(results[0], results[1]);
    for item in results {
        let row = item.unwrap();
        assert_eq!(row["success"], true);
        assert!((row["observedHours"].as_f64().unwrap() - 24.).abs() < 1e-6);
    }
    assert_eq!(plan.settings, settings);
}

#[test]
fn explicit_seeds_work_without_a_default_and_use_the_shared_plan() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["finiteInventory"] = true.into();
    settings["inventorySource"] = "cache".into();
    settings["cachedInventory"] = json!({"gold": 500, "exp": null});
    let plan = engine.compile(document(), settings).unwrap();
    let sim = Simulation::new_seeded(plan.clone(), Detail::Full, Some(0)).unwrap();
    assert!(Arc::ptr_eq(&sim.plan, &plan));
    assert_eq!(sim.production.seed(), Some(0));
    assert_eq!(sim.production.inventory("gold"), Some(500.));
    let mut results = engine.simulate_seeds(&plan, &[0], Detail::Full, 0);
    let output = results.pop().unwrap().unwrap();
    let report = &output["simulationReport"];
    assert_eq!(report["production"]["assumptions"]["seed"], 0);
    assert_eq!(report["inputs"]["options"]["production"]["seed"], 0);
    assert!(report["production"]["events"].as_array().unwrap().len() > 1);
    assert!(engine.simulate(plan, Detail::Score).is_err());
}

#[test]
fn full_reports_reproduce_warmup_and_isolate_cached_rosters() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["warmupDays"] = 1.into();
    settings["fixedSeed"] = 42.into();
    let maximum = engine.compile(document(), settings.clone()).unwrap();
    settings["operatorMode"] = "cache".into();
    settings["cachedOperators"] = json!([
        {"operator":"芬","elitePhase":0,"level":1},
        {"operator":"香草","elitePhase":0,"level":1}
    ]);
    let plan = engine.compile(document(), settings).unwrap();
    assert!(!Arc::ptr_eq(&maximum.game, &plan.game));
    let id = plan.game.lookup("芬").unwrap();
    assert_eq!(plan.game.ops[id].elite_phase, 0);
    assert!(maximum.game.ops[id].elite_phase > 0);

    let seeds = [43, 42];
    let results = engine.simulate_seeds(&plan, &seeds, Detail::Full, 2);
    let a = results[0].as_ref().unwrap();
    let b = results[1].as_ref().unwrap();
    assert_eq!(b, &engine.simulate(plan, Detail::Full).unwrap());
    let a = &a["simulationReport"];
    let b = &b["simulationReport"];
    assert_eq!(a["inputs"]["options"]["production"]["seed"], 43);
    assert_eq!(a["production"]["assumptions"]["seed"], 43);
    assert_ne!(a["production"]["events"], b["production"]["events"]);
    assert!((a["elapsedHours"].as_f64().unwrap() - 48.).abs() < 1e-6);
    assert!((a["observedHours"].as_f64().unwrap() - 24.).abs() < 1e-6);
}

#[test]
fn empty_batches_and_theoretical_plans_do_not_run_seeded_simulations() {
    assert!(Engine::load_game_data(b"{}").is_err());
    let engine = Engine::load_game_data(&[]).unwrap();
    let mut settings = sampling();
    settings["expectationMode"] = true.into();
    let plan = engine.compile(document(), settings).unwrap();
    assert!(engine.simulate_batch(&[], Detail::Score, 0).is_empty());
    assert!(
        engine
            .simulate_seeds(&plan, &[], Detail::Score, 0)
            .is_empty()
    );
    let results = engine.simulate_seeds(&plan, &[42, 43], Detail::Score, 2);
    assert_eq!(results.len(), 2);
    assert!(results.iter().all(Result::is_err));
}
