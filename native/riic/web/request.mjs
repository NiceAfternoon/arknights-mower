// Match incomeSeed before starting a native run or a fallback. Compiled
// handles already own their settings. An explicit seed of zero is valid.
export function sampled(input) {
  const settings = input?.settings
  if (settings?.expectationMode !== false || settings.seed !== undefined) return input
  const fixed = Object.hasOwn(settings, 'fixedSeed') ? settings.fixedSeed : settings.tailorSeed
  if (fixed != null) return input
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]
  return { ...input, settings: { ...settings, seed } }
}
