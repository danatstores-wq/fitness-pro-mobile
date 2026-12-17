import * as HealthPlatform from "@appeeky/expo-healthkit";

export type StepReadResult =
  | { available: false; steps: null }
  | { available: true; steps: number };

export function isStepCountAvailable(): boolean {
  return HealthPlatform.isAvailable();
}

export async function requestAndReadTodaySteps(): Promise<StepReadResult> {
  if (!HealthPlatform.isAvailable()) return { available: false, steps: null };
  try {
    await HealthPlatform.requestAuthorization({ toRead: [HealthPlatform.QuantityType.stepCount] });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Health Connect authorization request failed: ${detail}`);
  }
  try {
    return await readTodaySteps();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Health Connect step-count query failed: ${detail}`);
  }
}

export async function readTodaySteps(): Promise<StepReadResult> {
  if (!HealthPlatform.isAvailable()) return { available: false, steps: null };
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const result = await HealthPlatform.queryStatistics({
    type: HealthPlatform.QuantityType.stepCount,
    unit: HealthPlatform.Unit.count,
    from: start,
    to: now,
    options: HealthPlatform.StatisticsOption.cumulativeSum,
  });
  return { available: true, steps: Math.max(0, Math.round(result.sum ?? 0)) };
}
