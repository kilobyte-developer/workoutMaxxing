/**
 * Pedometer stub.
 *
 * Reports no step sensor, for the same reason as the Health Connect stub:
 * Node has no accelerometer, and "this phone cannot count steps" is a state
 * the app must handle correctly anyway.
 */

export const Pedometer = {
  async isAvailableAsync(): Promise<boolean> {
    return false;
  },
  async getPermissionsAsync() {
    return { granted: false, canAskAgain: true, expires: 'never' as const, status: 'undetermined' };
  },
  async requestPermissionsAsync() {
    return { granted: false, canAskAgain: true, expires: 'never' as const, status: 'denied' };
  },
  watchStepCount(): { remove: () => void } {
    return { remove: () => undefined };
  },
  async getStepCountAsync(): Promise<{ steps: number }> {
    return { steps: 0 };
  },
};
