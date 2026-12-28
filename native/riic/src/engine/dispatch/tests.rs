use super::*;
use crate::{Detail, Engine};
use serde_json::json;

#[test]
fn failed_room_yields_dispatch_and_resumes_only_after_a_relevant_read() {
    let engine = Engine::load_game_data(&[]).unwrap();
    let plan = engine
        .compile(
            json!({"plan1":{
                "room_3_3":{"name":"发电站","plans":[]},
                "central":{"plans":[{"agent":"芬","replacement":["香草"]}]},
                "meeting":{"plans":[{"agent":"克洛丝","replacement":["米格鲁"]}]},
                "dormitory_1":{"plans":[{"agent":"Free"}]}
            }}),
            json!({
                "operatorMode":"maximum","warmupDays":0,"sampleDays":1,
                "expectationMode":true,"weightMode":"custom","inventorySource":"manual"
            }),
        )
        .unwrap();
    let mut sim = Simulation::new(plan, Detail::Full).unwrap();
    sim.observe_initial();
    sim.runtime.initial_pending = false;
    sim.queue.clear();

    // Both rooms currently have a replacement. Only the central room has
    // exhausted its confirmation retries. Return the other primary first.
    let mut returning = |r| {
        let seat = slot(r, 0);
        let primary = sim.data.rules.primary[seat];
        let cover = sim.data.replacements(primary)[0];
        sim.data.set_position(primary, NONE);
        sim.data.set_position(cover, seat);
        sim.physical.confirm(&sim.data, r, &mut [cover]);
        let mut t = Task::new(T::On, -HOUR);
        t.plan.set(seat, primary, 1);
        t.started = true;
        (t, primary, cover)
    };
    let (mut blocked, central, cover) = returning(CENTRAL);
    let (other, meeting, _) = returning(MEETING);
    sim.queue.extend([blocked.clone(), other.clone()]);
    sim.retain_arrangement(&mut blocked, CENTRAL, "room confirmation incomplete");

    for _ in 0..3 {
        assert!(!sim.resume_failures());
        let selected = sim.ready_task().unwrap().unwrap();
        assert_eq!(selected.id, other.id);
    }
    let mut selected = sim.ready_task().unwrap().unwrap();
    assert!(sim.dispatch(&mut selected).unwrap().is_some());
    assert_eq!(sim.physical.positions[meeting], slot(MEETING, 0));
    assert!(!sim.queue.iter().any(|t| t.id == other.id));
    // An empty dorm also needs its neutral filler. Its dispatch must not
    // retry the central room or depend on the blocked room's reservation.
    let mut fill = sim.ready_task().unwrap().unwrap();
    assert_eq!(fill.kind, T::Fill);
    assert_ne!(fill.id, blocked.id);
    assert!(sim.dispatch(&mut fill).unwrap().is_some());
    let bed = slot(DORM, 0);
    assert_eq!(sim.physical.board.slots[bed], sim.data.game().filler(bed));
    for _ in 0..3 {
        assert!(!sim.resume_failures());
        assert!(sim.ready_task().unwrap().is_none());
        let held = sim.queue.iter().find(|t| t.id == blocked.id).unwrap();
        assert_eq!(held.retry_count, 1);
        assert_eq!(held.time, -HOUR);
        assert_eq!(held.plan, blocked.plan);
        assert!(held.failure.is_some());
        assert_eq!(sim.physical.positions[cover], slot(CENTRAL, 0));
    }

    sim.data.now += SECOND;
    sim.physical.time = hours(sim.data.now);
    assert!(!sim.resume_failures());
    sim.data.obs_mut(cover).stamp = Some(sim.data.now);
    assert!(sim.resume_failures());
    let mut resumed = sim.ready_task().unwrap().unwrap();
    assert_eq!(resumed.id, blocked.id);
    assert_eq!(resumed.time, -HOUR);
    assert_eq!(resumed.retry_due, Some(-HOUR));
    assert_eq!(resumed.plan, blocked.plan);
    assert!(sim.dispatch(&mut resumed).unwrap().is_some());
    assert_eq!(sim.physical.positions[central], slot(CENTRAL, 0));
    assert!(!sim.queue.iter().any(|t| t.id == blocked.id));
}
