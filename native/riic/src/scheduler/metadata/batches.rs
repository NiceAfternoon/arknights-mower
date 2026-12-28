use super::{Data, Group, Op, Protection, Transitions, recovery, requests, shared};
use crate::plan::Priority;
use smallvec::SmallVec;

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Kind {
    Ordinary,
    Full,
    Release,
}

pub(super) struct Batch {
    pub due: i64,
    pub names: SmallVec<[Op; 3]>,
    pub kind: Kind,
}

pub(super) type Batches = SmallVec<[Batch; 8]>;

// At most twenty physical slots. Preserve the first occurrence of a due
// time, including ties across groups, without building a hash table.
fn add(out: &mut Batches, due: i64, names: &[Op], kind: Kind) {
    if let Some(batch) = out.iter_mut().find(|b| b.due == due) {
        if kind == Kind::Full {
            batch.kind = kind
        }
        batch.names.extend_from_slice(names);
    } else {
        out.push(Batch {
            due,
            names: SmallVec::from_slice(names),
            kind,
        });
    }
}

pub(super) fn waiting_for_binding(d: &Data, n: Op) -> bool {
    d.has(n) && d.spec(n).independent() && shared::has_resting_binding(d, n, &Transitions::new())
}

pub(super) fn sync(actual: &mut Data, d: &Data, g: Group) {
    if d.full_members.contains_key(&g) && d.group_resting(g) && actual.group_resting(g) {
        recovery::copy_group(actual, d, g)
    }
}

/// Real planning carries active group timers back to the physical scheduler.
/// Forecasts already own the projected state, and never produce idle releases.
pub(super) fn batches(mut actual: Option<&mut Data>, d: &mut Data, p: &Protection) -> Batches {
    // Only recovery latches change before generation. A bed index remains
    // valid throughout this pass and preserves the observation's original time.
    type Beds = SmallVec<[usize; 6]>;
    let mut groups = SmallVec::<[(Group, Beds); 8]>::new();
    let mut release = Batches::new();
    for (index, &b) in d.beds.iter().enumerate() {
        let n = b.name;
        if !d.has(n)
            || !b.group && !d.effective_free(&b, &[], &[])
            || p.names.contains(n)
            || p.groups.contains(&d.group(n))
            || p.slots & (1 << b.position) != 0
        {
            continue;
        }
        let spec = d.spec(n);
        let g = d.group(n);
        let waiting = waiting_for_binding(actual.as_deref().unwrap_or(d), n);
        if !waiting
            && (!spec.multi() || spec.independent() || spec.shift_group != 0)
            && (g == 0
                || spec.anchor()
                || spec.high()
                    && !spec.workaholic
                    && !spec.dorm()
                    && d.full_members
                        .get(&g)
                        .is_some_and(|members| members.contains(&n)))
        {
            if let Some((_, beds)) = groups.iter_mut().find(|(id, _)| *id == g) {
                beds.push(index)
            } else {
                groups.push((g, smallvec::smallvec![index]))
            }
        }
        if actual.is_some() && d.rules.free_room && !b.group && !spec.limit && !d.skip_release(n) {
            let due = if d.observed_full(n) {
                Some(d.now)
            } else {
                b.time
            };
            if let Some(time) = due {
                add(&mut release, time, &[n], Kind::Release)
            }
        }
    }
    let mut returns = Batches::new();
    for (g, beds) in groups {
        if requests::held(d, g, false) {
            continue;
        }
        let mut primaries: Beds = beds
            .iter()
            .copied()
            .filter(|&i| {
                let spec = d.spec(d.beds[i].name);
                spec.high() && (!spec.multi() || spec.independent() || spec.shift_group != 0)
            })
            .collect();
        if g == 0 {
            for i in primaries {
                let b = &d.beds[i];
                let id = b.name;
                let due = if recovery::mood_complete(d, id) {
                    Some(d.now)
                } else {
                    b.time
                };
                if let Some(time) = due {
                    add(
                        &mut returns,
                        time,
                        &[id],
                        if d.spec(id).rest_full {
                            Kind::Full
                        } else {
                            Kind::Ordinary
                        },
                    );
                }
            }
            continue;
        }
        if primaries
            .iter()
            .any(|&i| d.spec(d.beds[i].name).priority == Priority::High)
        {
            primaries.retain(|i| d.spec(d.beds[*i].name).priority == Priority::High);
        } else {
            primaries.retain(|i| !d.spec(d.beds[*i].name).standby())
        }
        let deadline = recovery::deadline(d, g);
        if let Some(state) = actual.as_deref_mut() {
            sync(state, d, g)
        }
        let (due, kind) = if deadline.strict() {
            if primaries.is_empty() {
                primaries.extend(beds.into_iter().filter(|&i| d.spec(d.beds[i].name).high()))
            }
            (deadline.time, Kind::Full)
        } else {
            (
                primaries.iter().filter_map(|&i| d.beds[i].time).min(),
                Kind::Ordinary,
            )
        };
        if let Some(time) = due {
            let names: SmallVec<[Op; 6]> = primaries.into_iter().map(|i| d.beds[i].name).collect();
            add(&mut returns, time, &names, kind)
        }
    }
    returns.extend(release);
    returns
}
