use super::*;
use crate::{
    catalog::GameData,
    plan::{Plan, tests::fixture},
};
use serde_json::json;
use std::sync::Arc;

#[test]
fn requested_rest_matches_ordered_binding_intersections() {
    let mut d = Data::new(Arc::new(fixture("shared-working-swap").unwrap()));
    let owner = d.game().lookup("乌尔比安").unwrap();
    let groups: Vec<_> = d.spec(owner).bindings.iter().map(|b| b.group).collect();
    assert_eq!(groups.len(), 3);
    for resting in 0..8 {
        for (i, &g) in groups.iter().enumerate() {
            d.shifts.insert(g, resting & (1 << i) != 0);
        }
        for requested in 0..8 {
            let names: Vec<_> = d
                .order
                .iter()
                .rev()
                .copied()
                .filter(|&n| {
                    groups
                        .iter()
                        .enumerate()
                        .any(|(i, &g)| g == d.group(n) && requested & (1 << i) != 0)
                })
                .collect();
            let changes: Transitions = d
                .request_groups(&names)
                .into_iter()
                .map(|g| (g, true))
                .collect();
            let active = shared::resting_bindings(&d, owner, &changes);
            assert_eq!(
                covers(&d, owner, &names),
                shared::replacements(&d, owner, &active)
            );
            for &id in d.order.iter() {
                assert_eq!(
                    primary_replacement(&d, owner, id, &names),
                    active
                        .iter()
                        .any(|&g| shared::same_primary(&d, owner, id, Some(g)))
                );
            }
        }
    }
}

#[test]
fn handoff_displaces_a_busy_cover_to_the_first_eligible_spare() {
    let plan = Plan::compile(
        Arc::new(GameData::bundled().unwrap()),
        json!({"plan1":{
            "room_3_3":{"name":"发电站","plans":[]},
            "central":{"plans":[
                {"agent":"芬","replacement":["香草"]},
                {"agent":"克洛丝","replacement":["香草","翎羽","米格鲁"]}
            ]},
            "dormitory_1":{"plans":[{"agent":"Free"},{"agent":"Free"}]}
        }}),
        json!({"operatorMode":"maximum","warmupDays":0,"sampleDays":1,"expectationMode":true,"weightMode":"custom","inventorySource":"manual"}),
    )
    .unwrap();
    let mut d = Data::new(Arc::new(plan));
    let owner = d.rules.primary[0];
    let [cover, first, second] =
        ["香草", "翎羽", "米格鲁"].map(|name| d.game().lookup(name).unwrap());
    d.set_position(owner, 0);
    d.set_position(cover, 1);
    for id in [cover, first, second] {
        d.obs_mut(id).stamp = Some(0);
        d.obs_mut(id).mood = 24.;
    }
    let options = Options::default();
    assert_eq!(handoff(&d, &[owner], &options).unwrap().get(1), first);
    d.claims_mut().busy.insert(first);
    assert_eq!(handoff(&d, &[owner], &options).unwrap().get(1), second);
    d.claims_mut().busy.insert(second);
    assert!(handoff(&d, &[owner], &options).is_none());
    assert_eq!(d.at(1), cover);
}
