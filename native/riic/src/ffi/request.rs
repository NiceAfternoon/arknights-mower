use super::{Arc, Plan, Runtime, Value, write_result};
use crate::Detail;
use serde::Deserialize;

#[derive(Deserialize, Default)]
#[serde(rename_all = "lowercase")]
enum Output {
    Full,
    #[default]
    Score,
}

impl From<Output> for Detail {
    fn from(output: Output) -> Self {
        match output {
            Output::Full => Detail::Full,
            Output::Score => Detail::Score,
        }
    }
}

#[derive(Deserialize)]
#[serde(untagged, deny_unknown_fields)]
enum Input {
    Compiled { handle: u32 },
    Document { plan: Value, settings: Value },
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Request {
    Compile {
        plan: Value,
        settings: Value,
    },
    Release {
        handle: u32,
    },
    Simulate {
        input: Input,
        detail: Option<Output>,
    },
    SimulateBatch {
        inputs: Vec<Input>,
        #[serde(default)]
        detail: Output,
        #[serde(default)]
        workers: usize,
    },
    SimulateSeeds {
        handle: u32,
        seeds: Vec<u32>,
        #[serde(default)]
        detail: Output,
        #[serde(default)]
        workers: usize,
    },
}

fn workers(count: usize) -> Result<usize, String> {
    if cfg!(target_arch = "wasm32") {
        if count > 1 {
            return Err("每个 WebAssembly Worker 只支持一个演算线程".into());
        }
        Ok(1)
    } else {
        Ok(count)
    }
}

/// Full reports can each have millions of numbers. Serialize at most one
/// worker wave at a time and release it before starting the next. The caller
/// discards the partial buffer if any sample fails.
fn batch<I, T: serde::Serialize>(
    bytes: &mut Vec<u8>,
    inputs: &[I],
    width: usize,
    run: impl Fn(&[I]) -> Vec<Result<T, String>>,
) -> Result<(), String> {
    bytes.clear();
    bytes.extend_from_slice(br#"{"result":["#);
    let mut index = 0;
    for chunk in inputs.chunks(width.max(1)) {
        let results = run(chunk);
        if results.len() != chunk.len() {
            return Err("批量演算结果数量与输入不符".into());
        }
        for item in results {
            if index > 0 {
                bytes.push(b',');
            }
            index += 1;
            let value = item.map_err(|e| format!("第 {index} 个样本：{e}"))?;
            serde_json::to_writer(&mut *bytes, &value).map_err(|e| e.to_string())?;
        }
    }
    bytes.extend_from_slice(b"]}");
    Ok(())
}

fn parse(bytes: &[u8]) -> Result<Request, String> {
    serde_json::from_slice(bytes).map_err(|e| format!("无效的演算请求：{e}"))
}

#[test]
fn error_indexes_continue_between_batches() {
    let mut bytes = vec![];
    let error = batch(&mut bytes, &[1, 2, 3, 4], 2, |items| {
        items
            .iter()
            .map(|&i| if i == 3 { Err("测试".into()) } else { Ok(i) })
            .collect()
    })
    .unwrap_err();
    assert_eq!(error, "第 3 个样本：测试");
}

impl Runtime {
    fn get(&self, handle: u32) -> Result<&Arc<Plan>, String> {
        self.plans
            .get(&handle)
            .ok_or_else(|| "已编译排班不存在或已释放".into())
    }

    fn resolve(&self, input: Input) -> Result<Arc<Plan>, String> {
        match input {
            Input::Compiled { handle } => self.get(handle).cloned(),
            Input::Document { plan, settings } => self.engine.compile(plan, settings),
        }
    }

    pub(super) fn recorded(&self, bytes: &[u8]) -> Result<crate::Recorded, String> {
        match parse(bytes)? {
            Request::Simulate {
                input,
                detail: None | Some(Output::Full),
            } => self.engine.simulate_recorded(self.resolve(input)?),
            _ => Err("分段传输只支持单次完整演算".into()),
        }
    }

    pub(super) fn dispatch(&mut self, bytes: &mut Vec<u8>) -> Result<(), String> {
        match parse(bytes)? {
            Request::Compile { plan, settings } => {
                let compiled = self.engine.compile(plan, settings)?;
                // Avoid reusing a released handle even when the plan pool is empty.
                self.next = self.next.checked_add(1).ok_or("排班编号已用尽")?;
                self.plans.insert(self.next, compiled);
                write_result(bytes, self.next)
            }
            Request::Release { handle } => {
                self.plans
                    .remove(&handle)
                    .ok_or("已编译排班不存在或已释放")?;
                write_result(bytes, Value::Null)
            }
            Request::Simulate { input, detail } => {
                let report = self.engine.record(
                    self.resolve(input)?,
                    detail.unwrap_or(Output::Full).into(),
                    None,
                )?;
                write_result(bytes, report)
            }
            Request::SimulateBatch {
                inputs,
                detail,
                workers: count,
            } => {
                let count = workers(count)?;
                let plans = inputs
                    .into_iter()
                    .enumerate()
                    .map(|(index, input)| {
                        self.resolve(input)
                            .map_err(|e| format!("第 {} 个样本：{e}", index + 1))
                    })
                    .collect::<Result<Vec<_>, _>>()?;
                match detail {
                    Output::Score => batch(bytes, &plans, plans.len(), |items| {
                        self.engine.simulate_batch(items, Detail::Score, count)
                    }),
                    Output::Full => {
                        let width = crate::api::parallelism(plans.len(), count);
                        batch(bytes, &plans, width, |items| {
                            self.engine.simulate_batch_recorded(items, width)
                        })
                    }
                }
            }
            Request::SimulateSeeds {
                handle,
                seeds,
                detail,
                workers: count,
            } => {
                let plan = self.get(handle)?;
                let count = workers(count)?;
                match detail {
                    Output::Score => batch(bytes, &seeds, seeds.len(), |items| {
                        self.engine
                            .simulate_seeds(plan, items, Detail::Score, count)
                    }),
                    Output::Full => {
                        let width = crate::api::parallelism(seeds.len(), count);
                        batch(bytes, &seeds, width, |items| {
                            self.engine.simulate_seeds_recorded(plan, items, width)
                        })
                    }
                }
            }
        }
    }
}
