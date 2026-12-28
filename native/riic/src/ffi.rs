//! Shared C and wasm32 ABI. Each caller exclusively owns a session and its byte buffer.
//! Prepare an input, write that many bytes, execute, then copy the output before
//! preparing another input. Only the library allocates or frees Rust memory.
use crate::{Engine, Plan, api::PacketFormat};
use serde::Serialize;
use serde_json::Value;
use std::{
    collections::HashMap,
    panic::{AssertUnwindSafe, catch_unwind},
    ptr,
    sync::Arc,
};

mod recorded;
mod request;
#[cfg(test)]
mod tests;

struct Runtime {
    engine: Engine,
    plans: HashMap<u32, Arc<Plan>>,
    next: u32,
}

#[derive(Default)]
pub struct Session {
    runtime: Option<Runtime>,
    bytes: Vec<u8>,
    prepared: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
enum Reply<T> {
    Result(T),
    Error(String),
}

fn write_result(bytes: &mut Vec<u8>, result: impl Serialize) -> Result<(), String> {
    bytes.clear();
    serde_json::to_writer(bytes, &Reply::Result(result)).map_err(|e| e.to_string())
}

impl crate::Recorded {
    /// Serialize a complete report for the Worker decoder. A failed run
    /// keeps its JSON diagnostics inside the same envelope as operation 3.
    pub fn write_packed(self, bytes: &mut Vec<u8>) -> Result<(), String> {
        if self.metadata["success"] == true {
            recorded::write(bytes, self, PacketFormat::Packed)
        } else {
            write_result(bytes, self.metadata)
        }
    }
}

impl Session {
    fn execute(&mut self, operation: u32) -> Result<(), String> {
        let result = match operation {
            0 if self.runtime.is_none() => {
                self.runtime = Some(Runtime {
                    engine: Engine::load_game_data(&self.bytes)?,
                    plans: HashMap::new(),
                    next: 0,
                });
                Value::Null
            }
            0 => return Err("游戏数据已经加载".into()),
            1 => {
                return self
                    .runtime
                    .as_mut()
                    .ok_or("请先加载游戏数据")?
                    .dispatch(&mut self.bytes);
            }
            2 | 3 => {
                let report = self
                    .runtime
                    .as_ref()
                    .ok_or("请先加载游戏数据")?
                    .recorded(&self.bytes)?;
                if operation == 3 {
                    return report.write_packed(&mut self.bytes);
                }
                if report.metadata["success"] == true {
                    return recorded::write(&mut self.bytes, report, PacketFormat::Columns);
                }
                report.metadata
            }
            _ => return Err("未知的演算接口操作".into()),
        };
        write_result(&mut self.bytes, result)
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn riic_abi_version() -> u32 {
    1
}

/// The optional binary response format for operation 2.
#[unsafe(no_mangle)]
pub extern "C" fn riic_report_version() -> u32 {
    1
}

/// The optional packed metadata format for operation 3.
#[unsafe(no_mangle)]
pub extern "C" fn riic_packed_report_version() -> u32 {
    2
}

#[unsafe(no_mangle)]
pub extern "C" fn riic_new() -> *mut Session {
    Box::into_raw(Box::default())
}

/// Reserve len writable bytes. Zero discards the previous response.
/// A null pointer indicates allocation failure.
///
/// # Safety
/// The session must be null or an exclusively owned live handle from riic_new.
/// No previous input or output pointer may be used after this call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn riic_prepare(session: *mut Session, len: usize) -> *mut u8 {
    let Some(session) = (unsafe { session.as_mut() }) else {
        return ptr::null_mut();
    };
    session.prepared = false;
    session.bytes = Vec::new();
    if session.bytes.try_reserve_exact(len).is_err() {
        return ptr::null_mut();
    }
    session.bytes.resize(len, 0);
    session.prepared = true;
    session.bytes.as_mut_ptr()
}

/// Operation 0 loads the catalog (zero bytes selects the bundled data).
/// Operation 1 executes a UTF-8 JSON command. Operations 2 and 3 accept a
/// single full simulation and return RIICTBL1 or RIICTBL2 on success.
/// Other responses are JSON. Returns the number of bytes. Zero invalidates the session.
///
/// # Safety
/// The session must be null or an exclusively owned live handle from riic_new.
/// The caller must finish writing the input before executing.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn riic_execute(session: *mut Session, operation: u32) -> usize {
    let Some(session) = (unsafe { session.as_mut() }) else {
        return 0;
    };
    if !std::mem::take(&mut session.prepared) {
        return 0;
    }
    // A panic must never unwind through ctypes. A wasm trap is fatal to its instance.
    catch_unwind(AssertUnwindSafe(|| {
        if let Err(error) = session.execute(operation) {
            session.bytes.clear();
            if serde_json::to_writer(&mut session.bytes, &Reply::<Value>::Error(error)).is_err() {
                return 0;
            }
        }
        session.bytes.len()
    }))
    .unwrap_or(0)
}

/// # Safety
/// The session must be null or a live handle from riic_new. Read only the number
/// of bytes returned by riic_execute, before the next mutable operation.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn riic_output(session: *const Session) -> *const u8 {
    unsafe { session.as_ref() }.map_or(ptr::null(), |session| session.bytes.as_ptr())
}

/// # Safety
/// The session must be null or an exclusively owned live handle from riic_new.
/// Release it at most once. Every buffer and compiled plan expires with it.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn riic_free(session: *mut Session) {
    if !session.is_null() {
        unsafe { drop(Box::from_raw(session)) };
    }
}
