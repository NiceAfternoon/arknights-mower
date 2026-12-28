//! A loaded catalog can serve many plans. Each simulation owns its mutable state.
use crate::{
    catalog::GameData,
    engine::{Detail, Simulation},
    plan::Plan,
};
use serde_json::Value;
use std::sync::Arc;

#[cfg(test)]
mod tests;

pub struct Engine {
    game: Arc<GameData>,
}

/// A complete report. Positions, numeric columns, tracks and ledger rows
/// stay in native storage. Serialize this type or call `into_value` for the
/// complete response, including fields represented by placeholders in metadata.
#[derive(Default)]
pub struct Recorded {
    pub metadata: Value,
    pub columns: crate::engine::record::Columns,
    pub production: crate::production::ProductionLog,
    pub timeline: crate::display::Timeline,
}
impl Recorded {
    pub fn into_value(mut self) -> Value {
        if self.metadata.get("timelineData").is_some() {
            self.metadata["timelineData"] = self.timeline.into_value();
        }
        if self.metadata["simulationReport"]["production"].is_object() {
            self.production
                .attach(&mut self.metadata["simulationReport"]["production"]);
        }
        if self.metadata["simulationReport"]["compactSegments"].is_object() {
            self.columns
                .attach(&mut self.metadata["simulationReport"]["compactSegments"]);
        }
        self.metadata
    }
    pub(crate) fn packet_metadata(&self, format: PacketFormat) -> impl serde::Serialize + '_ {
        ReportView {
            data: self,
            node: &self.metadata,
            part: Part::Root,
            packet: Some(format),
        }
    }
}

// Insert the numeric slices only as the serializer reaches the interval
// record. A month of moods need not become millions of temporary Values.
impl serde::Serialize for Recorded {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        ReportView {
            data: self,
            node: &self.metadata,
            part: Part::Root,
            packet: None,
        }
        .serialize(serializer)
    }
}

/// Both packet formats carry five numeric columns separately. Packed also
/// shares repeated labels between intervals, transactions and slot maps.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum PacketFormat {
    Columns,
    Packed,
}

#[derive(Clone, Copy)]
enum Part {
    Root,
    Report,
    Production,
    Ledger,
    Segments,
}

#[derive(Clone, Copy)]
struct ReportView<'a> {
    node: &'a Value,
    part: Part,
    data: &'a Recorded,
    packet: Option<PacketFormat>,
}
impl serde::Serialize for ReportView<'_> {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        use serde::ser::SerializeMap;
        let Some(node) = self.node.as_object() else {
            return self.node.serialize(serializer);
        };
        let columns = matches!(self.part, Part::Segments) && self.packet.is_none();
        let packed = self.packet == Some(PacketFormat::Packed);
        let mut out = serializer.serialize_map(Some(node.len() + if columns { 5 } else { 0 }))?;
        let log = &self.data.production;
        for (key, value) in node {
            let nested = |part| ReportView {
                node: value,
                part,
                ..*self
            };
            match (self.part, key.as_str()) {
                (Part::Root, "simulationReport") => {
                    out.serialize_entry(key, &nested(Part::Report))?
                }
                (Part::Root, "timelineData") if packed => {
                    out.serialize_entry(key, &self.data.timeline.packed())?
                }
                (Part::Root, "timelineData") => out.serialize_entry(key, &self.data.timeline)?,
                (Part::Report, "compactSegments") => {
                    out.serialize_entry(key, &nested(Part::Segments))?
                }
                (Part::Segments, "positions") => match &self.data.columns.positions {
                    Some(table) if packed => out.serialize_entry(key, &table.packed())?,
                    Some(table) => out.serialize_entry(key, table)?,
                    None => out.serialize_entry(key, value)?,
                },
                (Part::Report, "production") => {
                    out.serialize_entry(key, &nested(Part::Production))?
                }
                (Part::Production, "events") if packed => {
                    out.serialize_entry(key, &log.events_packed())?
                }
                (Part::Ledger, "entries") if packed => {
                    out.serialize_entry(key, &log.transaction_range())?
                }
                (Part::Ledger, "appliedReasons") if packed => {
                    out.serialize_entry(key, &log.transaction_labels())?
                }
                (Part::Production, "events") => out.serialize_entry(key, &log.events())?,
                (Part::Production, "ledger") => out.serialize_entry(key, &nested(Part::Ledger))?,
                (Part::Ledger, "entries") => out.serialize_entry(key, &log.entries())?,
                (Part::Ledger, "appliedReasons") => {
                    out.serialize_entry(key, &log.applied_reasons())?
                }
                _ => out.serialize_entry(key, value)?,
            }
        }
        if columns {
            let data = &self.data.columns;
            out.serialize_entry("times", &data.times)?;
            out.serialize_entry("indexes", &data.indexes)?;
            out.serialize_entry("widths", &data.widths)?;
            out.serialize_entry("moods", &data.moods)?;
            out.serialize_entry("efficiency", &data.efficiency)?;
        }
        out.end()
    }
}

impl Engine {
    /// An empty slice selects the catalog bundled with this build.
    pub fn load_game_data(bytes: &[u8]) -> Result<Self, String> {
        let game = if bytes.is_empty() {
            GameData::bundled()?
        } else {
            GameData::load(bytes)?
        };
        Ok(Self {
            game: Arc::new(game),
        })
    }

    pub fn compile(&self, document: Value, settings: Value) -> Result<Arc<Plan>, String> {
        Plan::compile(self.game.clone(), document, settings).map(Arc::new)
    }

    pub fn simulate(&self, plan: Arc<Plan>, detail: Detail) -> Result<Value, String> {
        self.record(plan, detail, None).map(Recorded::into_value)
    }

    pub fn simulate_recorded(&self, plan: Arc<Plan>) -> Result<Recorded, String> {
        self.record(plan, Detail::Full, None)
    }

    pub(crate) fn record(
        &self,
        plan: Arc<Plan>,
        detail: Detail,
        seed: Option<u32>,
    ) -> Result<Recorded, String> {
        let mut sim = Simulation::new_seeded(plan, detail, seed)?;
        if let Err(problem) = sim.run() {
            return Ok(Recorded {
                metadata: sim.incomplete(Some(&problem)),
                ..Default::default()
            });
        }
        sim.recorded()
    }

    /// Return one result per input in input order. Zero workers uses available CPUs.
    pub fn simulate_batch(
        &self,
        plans: &[Arc<Plan>],
        detail: Detail,
        workers: usize,
    ) -> Vec<Result<Value, String>> {
        ordered_map(plans.len(), workers, |i| {
            self.simulate(plans[i].clone(), detail)
        })
    }

    /// Run each seed independently, including repeated seeds and the entire warmup.
    /// The plan must be compiled in sampling mode.
    pub fn simulate_seeds(
        &self,
        plan: &Arc<Plan>,
        seeds: &[u32],
        detail: Detail,
        workers: usize,
    ) -> Vec<Result<Value, String>> {
        ordered_map(seeds.len(), workers, |i| {
            self.record(plan.clone(), detail, Some(seeds[i]))
                .map(Recorded::into_value)
        })
    }

    /// Keep the recorded columns and ledger in typed storage for bulk export.
    pub fn simulate_batch_recorded(
        &self,
        plans: &[Arc<Plan>],
        workers: usize,
    ) -> Vec<Result<Recorded, String>> {
        ordered_map(plans.len(), workers, |i| {
            self.simulate_recorded(plans[i].clone())
        })
    }

    pub fn simulate_seeds_recorded(
        &self,
        plan: &Arc<Plan>,
        seeds: &[u32],
        workers: usize,
    ) -> Vec<Result<Recorded, String>> {
        ordered_map(seeds.len(), workers, |i| {
            self.record(plan.clone(), Detail::Full, Some(seeds[i]))
        })
    }
}

pub(crate) fn parallelism(len: usize, workers: usize) -> usize {
    if len <= 1 || workers == 1 || cfg!(target_family = "wasm") {
        return 1;
    }
    let available = std::thread::available_parallelism().map_or(1, usize::from);
    let requested = if workers == 0 { available } else { workers };
    requested.min(available).min(len)
}

#[cfg(target_family = "wasm")]
fn ordered_map<T>(len: usize, _: usize, run: impl Fn(usize) -> T) -> Vec<T> {
    (0..len).map(run).collect()
}

#[cfg(not(target_family = "wasm"))]
fn ordered_map<T: Send>(len: usize, workers: usize, run: impl Fn(usize) -> T + Sync) -> Vec<T> {
    use std::{sync::Mutex, thread};

    let width = parallelism(len, workers);
    if width == 1 {
        return (0..len).map(run).collect();
    }
    let mut results: Vec<Option<T>> = (0..len).map(|_| None).collect();
    let jobs = Mutex::new(results.iter_mut().enumerate());
    thread::scope(|scope| {
        let work = || loop {
            // The mutex only assigns a unique output slot. Simulations run outside it.
            let job = jobs.lock().unwrap().next();
            let Some((index, slot)) = job else { break };
            *slot = Some(run(index));
        };
        for _ in 1..width {
            if thread::Builder::new().spawn_scoped(scope, work).is_err() {
                // The calling thread can finish the queue if the OS limits threads.
                break;
            }
        }
        work();
    });
    results.into_iter().map(Option::unwrap).collect()
}
