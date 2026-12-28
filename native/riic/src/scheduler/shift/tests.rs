use super::*;
use crate::{catalog::GameData, plan::Plan, scheduler::dependency};
use serde_json::{Value, json};
use std::sync::{Arc, LazyLock};

fn data(mut doc: Value) -> Data {
    static GAME: LazyLock<Arc<GameData>> = LazyLock::new(|| Arc::new(GameData::bundled().unwrap()));
    for room in ["room_3_1", "room_3_2", "room_3_3"] {
        doc["plan1"][room] = json!({"name":"发电站","plans":[]});
    }
    let plan = Plan::compile(
        GAME.clone(),
        doc,
        json!({
            "operatorMode":"maximum","warmupDays":0,"sampleDays":1,"expectationMode":true,"weightMode":"custom","inventorySource":"manual"
        }),
    )
    .unwrap();
    Data::new(Arc::new(plan))
}

fn place(d: &mut Data, s: Slot, id: Op) {
    d.set_position(id, s);
    if let Some(index) = d.bed_index(id) {
        d.beds[index].name = id;
        d.beds[index].time = Some(0);
    }
}

fn place_all(d: &mut Data) {
    for &n in d.order.clone().iter() {
        if d.spec(n).high() {
            place(d, d.spec(n).home, n);
        }
        let obs = d.obs_mut(n);
        obs.stamp = Some(0);
        obs.mood = 24.;
        obs.depletion = 1.;
    }
    d.commit(&Transitions::new());
}

fn pair(backup: Value) -> Data {
    let mut d = data(json!({
        "plan1":{
            "central":{"plans":[{"agent":"芬","group":"a","replacement":["香草"]},
                {"agent":"克洛丝","group":"b","replacement":["翎羽"]}]},
            "dormitory_1":{"plans":[{"agent":"Free"},{"agent":"Free"},{"agent":"Free"}]}
        },
        "backup_plans":backup
    }));
    place_all(&mut d);
    d
}

#[test]
fn transitive_overlap_keeps_consumption_order_and_replays_by_deadline() {
    let d = pair(json!([]));
    let a = d.rules.primary[0];
    let b = d.rules.primary[1];
    let x = d.replacements(a)[0];
    let y = d.replacements(b)[0];
    let plan = |row: [Op; 2]| {
        let mut p = Arrangement::default();
        p.insert(CENTRAL, row);
        p
    };
    let late = Task::new(T::Off, 0).with_plan(plan([CURRENT, y]));
    let mut bridge = Task::new(T::Reorder, HOUR).with_plan(plan([x, b]));
    bridge.retry_due = Some(MINUTE);
    let mut retained = Task::new(T::On, 0).with_plan(plan([a, b]));
    retained.retained = true;
    let future = Task::new(T::On, MINUTE + 1).with_plan(plan([a, b]));
    let expected = [bridge.id, late.id];
    let (result, consumed) = coalesce(&d, plan([a, CURRENT]), &[late, bridge, retained, future]);
    assert_eq!(consumed, expected);
    assert_eq!(result, plan([a, b]));
}

#[test]
fn exhausted_members_only_lose_ordinary_work_and_their_cover_release() {
    let mut d =
        pair(json!([{"name":"exhaust","trigger":"True","conf":{"exhaust_require":["芬"]}}]));
    let a = d.rules.primary[0];
    let b = d.rules.primary[1];
    let x = d.replacements(a)[0];
    let y = d.replacements(b)[0];
    place(&mut d, slot(DORM, 2), x);
    let rules = d.swap(d.select().unwrap()).unwrap();
    assert!(rules.spec(a).exhaust);
    let mut task = Task::new(T::Off, 0);
    task.coordination = true;
    task.requests = vec![a, b];
    task.plan.insert(CENTRAL, [x, y]);
    task.plan.insert(DORM, [a, b, FREE]);
    let mut changes = shared::transitions(&d, &task.plan);
    let mut plan = task.plan.clone();
    assert!(intent::filter_exhausted(
        &d,
        &rules,
        &task,
        &mut plan,
        &mut changes,
        0
    ));
    assert_eq!(plan.row(CENTRAL), [CURRENT, y]);
    assert_eq!(plan.row(DORM), [CURRENT, b, CURRENT]);
    assert!(!changes.contains_key(&d.group(a)));
    assert_eq!(changes.get(&d.group(b)), Some(&true));
    for s in [0, slot(DORM, 0)] {
        let mut plan = task.plan.clone();
        assert!(!intent::filter_exhausted(
            &d,
            &rules,
            &task,
            &mut plan,
            &mut Transitions::new(),
            1 << s
        ));
        assert_eq!(plan, task.plan);
    }
}

/// Reproduce the pinned TS shared-dependency fixture. A and B require
/// incompatible covers for the same follower while both groups rest.
fn conflict(switch: bool) -> (Data, Task, Task) {
    let layers = if switch {
        json!([{"name":"b resting","trigger":"op_data.operators['芙蓉'].is_working() != True",
        "plan":{"room_1_2":{"plans":[{"agent":"炎熔","group":"b","replacement":["翎羽"]}]}}}])
    } else {
        json!([])
    };
    let mut d = data(json!({"plan1":{
        "room_1_1":{"name":"制造站","plans":[{"agent":"芬","group":"a","replacement":["香草"]}]},
        "room_1_2":{"name":"制造站","plans":[{"agent":"克洛丝","group":"a","replacement":["翎羽"]}]},
        "room_1_3":{"name":"制造站","plans":[{"agent":"芙蓉","group":"b","replacement":["安德切尔"]}]},
        "room_2_1":{"name":"制造站","plans":[{"agent":"调香师","group":"a","replacement":["安赛尔"],
            "group_bindings":[{"group":"b","replacement":["杜林"]}]}]},
        "dormitory_1":{"plans":[{"agent":"Free"},{"agent":"Free"},{"agent":"Free"},{"agent":"Free"},{"agent":"夜莺"}]}
    },"backup_plans":layers}));
    if switch {
        d.change_rules(Selection {
            plans: 1,
            groups: 1,
        })
        .unwrap();
    }
    let game = d.plan.game.clone();
    let n = |s| game.lookup(s).unwrap();
    for &id in d.order.clone().iter() {
        let obs = d.obs_mut(id);
        obs.mood = 24.;
        obs.stamp = Some(0);
    }
    for (i, name) in [
        "芬",
        if switch { "翎羽" } else { "克洛丝" },
        "安德切尔",
        "杜林",
    ]
    .into_iter()
    .enumerate()
    {
        place(&mut d, slot(OUTPUT + i, 0), n(name));
    }
    place(&mut d, slot(DORM, 0), n("芙蓉"));
    if switch {
        place(&mut d, slot(DORM, 1), n("炎熔"));
    }
    place(&mut d, slot(DORM, if switch { 2 } else { 1 }), n("调香师"));
    place(&mut d, slot(DORM, 4), n("夜莺"));
    d.obs_mut(n("芬")).mood = 2.;
    d.shifts.insert(d.group(n("芬")), false);
    d.shifts.insert(d.group(n("芙蓉")), true);
    d.commit(&Transitions::new());
    let mut failed = Task::new(T::Reorder, -HOUR);
    failed.failure = Some(Arc::new(task::Failure::default()));
    failed.plan.insert(OUTPUT, [n("香草")]);
    failed.plan.insert(OUTPUT + 1, [n("翎羽")]);
    failed
        .plan
        .insert(DORM, [CURRENT, CURRENT, CURRENT, n("芬"), CURRENT]);
    let mut candidate = Task::new(T::On, 0);
    candidate.plan.insert(OUTPUT + 2, [n("芙蓉")]);
    if switch {
        candidate.plan.insert(OUTPUT + 1, [n("炎熔")]);
    }
    (d, failed, candidate)
}

#[test]
fn dependency_release_proves_return_and_successor_in_isolation() {
    for switch in [false, true] {
        let (d, failed, candidate) = conflict(switch);
        let pending = vec![failed.clone()];
        let before = d.positions.clone();
        let changes = shared::transitions(&d, &failed.plan);
        assert!(!shared::normalize(
            &d,
            &mut failed.plan.clone(),
            &changes,
            failed.explicit
        ));
        assert!(
            dependency::verified(&d, &failed, &candidate, &pending),
            "backup={switch}"
        );
        assert_eq!(before, d.positions);
        assert_eq!(failed.plan, pending[0].plan);
        assert_eq!(failed.time, -HOUR);
        assert!(failed.failure.is_some());
        let mut future = candidate.clone();
        future.time = 1;
        assert!(!dependency::verified(&d, &failed, &future, &pending));
        let mut locked = failed.clone();
        locked.locked = true;
        assert!(!dependency::verified(&d, &locked, &candidate, &pending));
    }
}

#[test]
fn dependency_proof_respects_the_ten_minute_order_window() {
    let (d, mut failed, candidate) = conflict(false);
    // The successor still needs the returning worker to depart. Its full
    // preview must wait, while a protected preview only verifies the binding.
    failed.kind = T::Off;
    failed.coordination = true;
    failed.requests = vec![d.game().lookup("芙蓉").unwrap()];
    let before = d.positions.clone();
    for (kind, time, accepted) in [
        (T::RunOrder, -1, true),
        (T::RunOrder, 10 * MINUTE, true),
        (T::RunOrder, 10 * MINUTE + 1, false),
        (T::Refresh, 0, false),
        (T::Support, 0, true),
    ] {
        let pending = [failed.clone(), Task::new(kind, time)];
        assert_eq!(
            dependency::verified(&d, &failed, &candidate, &pending),
            accepted,
            "{kind:?} at {time}"
        );
        assert_eq!(before, d.positions);
        assert_eq!(pending[0].time, -HOUR);
    }
}

#[test]
fn failed_preview_leaves_physical_roster_and_pending_work_unchanged() {
    let (mut d, mut t, mut queued) = conflict(false);
    queued.time = HOUR;
    let mut q = vec![t.clone(), queued];
    let before = d.positions.clone();
    let shifts = d.shifts.clone();
    let error = prepare(&mut d, &mut t, &mut q, &Options::default()).unwrap_err();
    assert!(error.resource());
    assert_eq!(before, d.positions);
    assert_eq!(shifts, d.shifts);
    assert_eq!(q.len(), 2);
    assert_eq!(t.time, -HOUR);
    assert_eq!(t.plan, q[0].plan);
    assert_eq!(q[1].time, HOUR);
}

#[test]
fn delayed_backup_return_keeps_independent_slots_at_their_original_time() {
    let mut d = data(json!({
        "conf":{"rest_in_full":["克洛丝"]},
        "plan1":{
            "room_1_1":{"name":"制造站","plans":[{"agent":"芬","group":"g","replacement":["香草"]}]},
            "room_1_2":{"name":"制造站","plans":[{"agent":"克洛丝","group":"g","replacement":["翎羽"]}]},
            "room_1_3":{"name":"制造站","plans":[{"agent":"芙蓉","group":"h","replacement":["安德切尔"]}]},
            "dormitory_1":{"plans":[{"agent":"Free"},{"agent":"Free"},{"agent":"Free"}]}
        },
        "backup_plans":[{"name":"rest","trigger":"op_data.operators['芬'].is_working() != True",
          "plan":{"room_1_2":{"plans":[{"agent":"翎羽","replacement":["米格鲁"]}]}}}]
    }));
    d.change_rules(Selection {
        plans: 1,
        groups: 1,
    })
    .unwrap();
    place_all(&mut d);
    let game = d.plan.game.clone();
    let n = |s| game.lookup(s).unwrap();
    for (i, id) in ["芬", "克洛丝", "芙蓉"].into_iter().enumerate() {
        place(&mut d, slot(DORM, i), n(id));
    }
    place(&mut d, slot(OUTPUT, 0), n("香草"));
    place(&mut d, slot(OUTPUT + 2, 0), n("安德切尔"));
    d.obs_mut(n("克洛丝")).mood = 18.;
    d.beds
        .iter_mut()
        .find(|b| b.name == n("克洛丝"))
        .unwrap()
        .time = Some(3 * HOUR);
    d.shifts.insert(d.group(n("芬")), true);
    d.shifts.insert(d.group(n("芙蓉")), true);
    let mut t = Task::new(T::On, 0);
    t.plan.insert(OUTPUT, [n("芬")]);
    t.plan.insert(OUTPUT + 2, [n("芙蓉")]);
    let mut q = vec![t.clone()];
    let before = d.positions.clone();
    for _ in 0..3 {
        prepare(&mut d, &mut t, &mut q, &Options::default()).unwrap();
        assert_eq!(t.time, 3 * HOUR);
        assert_eq!(t.plan.row(OUTPUT), [n("芬")]);
        assert!(!t.plan.has(OUTPUT + 1));
        assert_eq!(q.len(), 2);
        let sibling = q.iter().find(|other| other.id != t.id).unwrap();
        assert_eq!(sibling.time, 0);
        assert_eq!(sibling.plan.row(OUTPUT + 2), [n("芙蓉")]);
        assert_eq!(d.positions, before);
        assert_eq!(d.selection.plans, 1);
    }
}

#[test]
fn deadlines_are_invalidated_in_the_preview_only() {
    let mut d = pair(
        json!([{"name":"exhaust","trigger":"op_data.operators['芬'].is_working() != True",
        "conf":{"exhaust_require":["克洛丝"]}}]),
    );
    d.change_rules(Selection {
        plans: 1,
        groups: 1,
    })
    .unwrap();
    let a = d.rules.primary[0];
    let b = d.rules.primary[1];
    let x = d.replacements(a)[0];
    place(&mut d, slot(DORM, 0), a);
    place(&mut d, 0, x);
    d.shifts.insert(d.group(a), true);
    d.obs_mut(b).mood = 0.5;
    let mut t = Task::new(T::On, 0);
    t.plan.insert(CENTRAL, [a, CURRENT]);
    let old = Task::new(T::Exhaust, HOUR / 2).meta(d.game().id(b));
    let mut q = vec![t.clone(), old.clone()];
    let before = d.positions.clone();
    for _ in 0..2 {
        prepare(&mut d, &mut t, &mut q, &Options::default()).unwrap();
        assert_eq!(t.conditions, Some(0));
        let sim = d.project(&[&t.plan], &t.shifts);
        assert_eq!(sim.pos(a), 0);
        assert!(sim.resting(b));
        assert_eq!(d.selection.plans, 1);
        assert_eq!(d.positions, before);
        assert_eq!(q.len(), 2);
        assert_eq!(q[1].id, old.id);
        assert_eq!(q[1].time, HOUR / 2);
    }
}

#[test]
fn transient_dorm_blacklist_survives_projection_until_the_next_rule_swap() {
    let mut d = pair(json!([]));
    let id = d.replacements(d.rules.primary[0])[0];
    assert!(!d.blacklisted(id));
    d.claims_mut().extra_blacklist.insert(id);
    let projected = d.project(&[], &Transitions::new());
    assert!(projected.blacklisted(id));
    assert_eq!(beds::tier(&projected, id), 7);
    let swapped = projected.swap(projected.selection).unwrap();
    assert!(!swapped.blacklisted(id));
}

#[test]
fn a_successor_waiting_for_a_different_bed_cannot_block_a_proven_return() {
    // The successor needs both the shared cover released by group b and a bed
    // for the displaced meeting-room primary. These are independent claims.
    let mut d = data(json!({
        "conf":{"free_room_exclusions":["米格鲁"],"resting_standby":["夜刀"]},
        "plan1":{
            "meeting":{"plans":[{"agent":"米格鲁"}]},
            "room_1_1":{"name":"制造站","plans":[{"agent":"芬","group":"a","replacement":["香草"]}]},
            "room_1_2":{"name":"制造站","plans":[{"agent":"克洛丝","replacement":["翎羽","夜刀"]}]},
            "room_1_3":{"name":"制造站","plans":[{"agent":"芙蓉","group":"b","replacement":["安德切尔"]}]},
            "room_2_1":{"name":"制造站","plans":[{"agent":"调香师","group":"a","replacement":["安赛尔"],
                "group_bindings":[{"group":"b","replacement":["杜林"]}]}]},
            "room_2_2":{"name":"制造站","plans":[{"agent":"玫兰莎","replacement":["月见夜"]}]},
            "dormitory_1":{"plans":[{"agent":"Free"},{"agent":"Free"},{"agent":"Free"},{"agent":"Free"},{"agent":"夜莺"}]}
        },
        "backup_plans":[{"name":"a resting","trigger":"op_data.operators['芬'].is_working() != True",
            "plan":{
                "meeting":{"plans":[{"agent":"卡缇"}]},
                "dormitory_1":{"plans":[{"agent":"梓兰"},{"agent":"Free"},{"agent":"Free"},{"agent":"Free"},{"agent":"Current"}]},
                "room_2_1":{"plans":[{"agent":"调香师","group":"a","replacement":["斑点"],
                    "group_bindings":[{"group":"b","replacement":["杜林"]}]}]}
            }}]
    }));
    let game = d.plan.game.clone();
    let n = |s| game.lookup(s).unwrap();
    for &id in d.order.clone().iter() {
        d.obs_mut(id).stamp = Some(0);
        d.obs_mut(id).mood = 24.;
    }
    for (i, name) in ["芬", "克洛丝", "安德切尔", "杜林", "月见夜"]
        .into_iter()
        .enumerate()
    {
        place(&mut d, slot(OUTPUT + i, 0), n(name));
    }
    place(&mut d, slot(MEETING, 0), n("米格鲁"));
    place(&mut d, slot(DORM, 0), n("芙蓉"));
    place(&mut d, slot(DORM, 1), n("调香师"));
    place(&mut d, slot(DORM, 2), n("玫兰莎"));
    place(&mut d, slot(DORM, 4), n("夜莺"));
    d.obs_mut(n("芬")).mood = 20.;
    d.obs_mut(n("夜刀")).mood = 10.;
    d.obs_mut(n("玫兰莎")).mood = 12.;
    d.beds
        .iter_mut()
        .find(|b| b.name == n("玫兰莎"))
        .unwrap()
        .time = Some(3 * HOUR);
    d.shifts.insert(d.group(n("芬")), false);
    d.shifts.insert(d.group(n("芙蓉")), true);
    d.commit(&Transitions::new());

    let mut failed = Task::new(T::Off, -HOUR);
    failed.failure = Some(Arc::new(task::Failure::default()));
    failed.coordination = true;
    failed.requests = vec![n("芬")];
    failed.plan.insert(OUTPUT, [n("香草")]);
    failed.plan.insert(OUTPUT + 1, [n("翎羽")]);
    failed
        .plan
        .insert(DORM, [CURRENT, n("夜刀"), CURRENT, n("芬"), CURRENT]);
    let mut candidate = Task::new(T::On, 0);
    candidate.plan.insert(OUTPUT + 2, [n("芙蓉")]);
    let before = d.positions.clone();
    let mut pending = vec![failed.clone()];
    assert!(dependency::verified(&d, &failed, &candidate, &pending));
    assert_eq!(d.positions, before);
    crate::scheduler::metadata::plan(&mut d, &mut pending).unwrap();
    assert!(
        pending
            .iter()
            .any(|t| t.kind == T::On && t.plan.get(slot(OUTPUT + 2, 0)) == n("芙蓉"))
    );
    let original = pending.iter().find(|t| t.id == failed.id).unwrap();
    assert_eq!(original.time, -HOUR);
    assert!(original.failure.is_some());

    let mut q = vec![candidate.clone()];
    prepare(&mut d, &mut candidate, &mut q, &Options::default()).unwrap();
    let mut returned = d.project(&[&candidate.plan], &candidate.shifts);
    let shifts = shared::transitions(&returned, &failed.plan);
    assert!(shared::normalize(&returned, &mut failed.plan, &shifts, 0));
    let err = prepare(&mut returned, &mut failed, &mut vec![], &Options::default()).unwrap_err();
    let Preview::Retention {
        names,
        proof: Some(_),
        ..
    } = err
    else {
        panic!("{err:?}")
    };
    assert_eq!(names, [n("米格鲁")]);
}
