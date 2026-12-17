export type StepReadResult =
  | { available: false; steps: null }
  | { available: true; steps: number };

// Automatic health-data access is intentionally unavailable on iOS.
// Android continues to use the shared Health Connect implementation.
export function isStepCountAvailable(): boolean {
  return false;
}

export async function requestAndReadTodaySteps(): Promise<StepReadResult> {
  return { available: false, steps: null };
}

export async function readTodaySteps(): Promise<StepReadResult> {
  return { available: false, steps: null };
}
