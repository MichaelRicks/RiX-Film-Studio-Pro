// A queued job starts later, and the backend would read the seed settings only then. So
// each job picks its seed at the click and sends it along with the request.

const MAX_SEED = 2147483647

/** The locked seed if locked, otherwise a fresh random one. */
export function pickJobSeed(settings: { seedLocked: boolean; lockedSeed: number }): number {
  return settings.seedLocked ? settings.lockedSeed : Math.floor(Math.random() * MAX_SEED)
}
