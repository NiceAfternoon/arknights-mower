//! Each binary report carries a 32-byte header, a UTF-8 JSON reply and five dense
//! columns. Six little-endian u32s following the magic give the JSON byte
//! length and the element counts of times, indexes, widths, moods and
//! efficiency. The two equal-length u32 columns keep the f64 columns aligned
//! after the numeric payload is copied into a standalone buffer.
//! RIICTBL2 additionally encodes positions, timeline templates and ledger
//! references as JSON tables. The numeric payload is identical in both versions.
use crate::{Recorded, api::PacketFormat};

const HEADER: usize = 32;
const INVALID: &str = "演算分段数据格式不兼容";
const TOO_LARGE: &str = "演算报告过大";

fn floats(bytes: &mut Vec<u8>, values: Vec<f64>) -> Result<(), String> {
    for number in values {
        if !number.is_finite() {
            return Err(INVALID.into());
        }
        bytes.extend_from_slice(&number.to_le_bytes());
    }
    Ok(())
}

pub(super) fn write(
    bytes: &mut Vec<u8>,
    recorded: Recorded,
    format: PacketFormat,
) -> Result<(), String> {
    let columns = &recorded.columns;
    if format == PacketFormat::Packed && columns.positions.is_none() {
        return Err(INVALID.into());
    }
    let packet = &recorded.metadata["simulationReport"]["compactSegments"];
    let positions = match columns.positions.as_ref() {
        Some(p) => p.len(),
        None => packet["positions"].as_array().ok_or(INVALID)?.len(),
    };
    let rooms = packet["rooms"].as_array().ok_or(INVALID)?.len();
    let operators = packet["operators"].as_array().ok_or(INVALID)?.len();
    let n = columns.indexes.len();
    if n.checked_mul(2) != Some(columns.times.len())
        || n != columns.widths.len()
        || n.checked_mul(rooms) != Some(columns.efficiency.len())
        || columns
            .indexes
            .iter()
            .any(|&index| index as usize >= positions)
        || columns
            .widths
            .iter()
            .any(|&width| width as usize > operators)
        || columns
            .widths
            .iter()
            .map(|&width| u64::from(width))
            .sum::<u64>()
            != columns.moods.len() as u64
    {
        return Err(INVALID.into());
    }
    bytes.clear();
    bytes.resize(HEADER, 0);
    bytes[..8].copy_from_slice(match format {
        PacketFormat::Columns => b"RIICTBL1",
        PacketFormat::Packed => b"RIICTBL2",
    });
    // Free metadata before reserving space for the large numeric payload.
    serde_json::to_writer(
        &mut *bytes,
        &super::Reply::Result(recorded.packet_metadata(format)),
    )
    .map_err(|e| e.to_string())?;
    let columns = recorded.columns;
    drop((
        recorded.production,
        recorded.metadata,
        recorded.timeline,
        columns.positions,
    ));
    let lengths = [
        bytes.len() - HEADER,
        columns.times.len(),
        n,
        columns.widths.len(),
        columns.moods.len(),
        columns.efficiency.len(),
    ];
    for (field, count) in bytes[8..HEADER].chunks_exact_mut(4).zip(lengths) {
        field.copy_from_slice(&u32::try_from(count).map_err(|_| TOO_LARGE)?.to_le_bytes());
    }
    let extra = [
        columns.times.len(),
        n,
        columns.moods.len(),
        columns.efficiency.len(),
    ]
    .into_iter()
    .try_fold(0usize, usize::checked_add)
    .and_then(|n| n.checked_mul(8))
    .ok_or(TOO_LARGE)?;
    bytes.try_reserve_exact(extra).map_err(|_| TOO_LARGE)?;
    floats(bytes, columns.times)?;
    for value in columns.indexes.into_iter().chain(columns.widths) {
        bytes.extend_from_slice(&value.to_le_bytes());
    }
    floats(bytes, columns.moods)?;
    floats(bytes, columns.efficiency)
}
