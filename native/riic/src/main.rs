//! Offline CLI for direct comparison with the worker's request and result.
use mower_riic::{
    Recorded,
    catalog::GameData,
    engine::{Detail, Simulation},
    plan::Plan,
};
use serde_json::{Value, json};
use std::{
    io::{self, Read, Write},
    sync::Arc,
    time::Instant,
};

fn calculate(full: bool) -> Result<Recorded, String> {
    let started = Instant::now();
    let mut input = Vec::new();
    io::stdin()
        .read_to_end(&mut input)
        .map_err(|e| e.to_string())?;
    let mut data: Value = serde_json::from_slice(&input).map_err(|e| e.to_string())?;
    let game = Arc::new(GameData::bundled()?);
    let plan = Arc::new(Plan::compile(
        game,
        data["plan"].take(),
        data["settings"].take(),
    )?);
    let mut sim = Simulation::new(
        plan.clone(),
        if full { Detail::Full } else { Detail::Score },
    )?;
    let start = Instant::now();
    if let Err(problem) = sim.run() {
        return Ok(Recorded {
            metadata: sim.incomplete(Some(&problem)),
            ..Default::default()
        });
    }
    let done = Instant::now();
    let result = sim.recorded()?;
    if std::env::args().any(|arg| arg == "--timing") {
        eprintln!(
            "{}",
            json!({"steps":sim.steps,"coreMs":(done-start).as_secs_f64()*1000.,"initializeMs":(start-started).as_secs_f64()*1000.,"reportMs":done.elapsed().as_secs_f64()*1000.})
        );
    }
    Ok(result)
}
fn main() {
    let packed = std::env::args().any(|arg| arg == "--packed");
    let full = packed || std::env::args().any(|arg| arg == "--full");
    let result = calculate(full).unwrap_or_else(|e| Recorded {
        metadata: json!({"success":false,"error":e}),
        ..Default::default()
    });
    let mut stdout = io::BufWriter::with_capacity(256 * 1024, io::stdout().lock());
    let success = result.metadata["success"] == true;
    let written = if packed {
        let mut bytes = Vec::new();
        result
            .write_packed(&mut bytes)
            .and_then(|()| stdout.write_all(&bytes).map_err(|e| e.to_string()))
    } else {
        serde_json::to_writer(&mut stdout, &result).map_err(|e| e.to_string())
    };
    if let Err(problem) = written.and_then(|()| stdout.flush().map_err(|e| e.to_string())) {
        eprintln!("{problem}");
        std::process::exit(1)
    }
    if !success {
        std::process::exit(1)
    }
}
