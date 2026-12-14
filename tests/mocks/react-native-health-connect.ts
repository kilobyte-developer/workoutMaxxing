/**
 * Health Connect stub.
 *
 * Unlike the SQLite and crypto mocks, there is no real implementation to
 * substitute here — Health Connect is an Android system service and the suite
 * runs in Node. So this reports the SDK as unavailable, which is both the
 * honest answer for the test environment and the more interesting default:
 * it exercises the fallback path that a phone without a provider takes.
 *
 * Tests that need the Health Connect branch build their own `StepSource`
 * rather than driving this stub, because what matters about that branch is
 * how `readSegment` ranks its answer, not how the native bridge is called.
 */

export const SdkAvailabilityStatus = {
  SDK_UNAVAILABLE: 1,
  SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED: 2,
  SDK_AVAILABLE: 3,
} as const;

export async function getSdkStatus(): Promise<number> {
  return SdkAvailabilityStatus.SDK_UNAVAILABLE;
}

export async function initialize(): Promise<boolean> {
  return false;
}

export async function getGrantedPermissions(): Promise<unknown[]> {
  return [];
}

export async function requestPermission(): Promise<unknown[]> {
  return [];
}

export async function aggregateRecord(): Promise<never> {
  throw new Error('Health Connect is not available in the test environment');
}
