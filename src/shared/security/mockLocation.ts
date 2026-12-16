// Kept free of native/storage imports so location utilities (and their tests) can use it directly.

/**
 * Mock-location readings seen in this app session. Android 6+ has no device-wide "mock location" switch an
 * app may read, so a mocked GPS fix (Location.isFromMockProvider / isMock) is the reliable signal. The
 * DeviceSecurityGate reports it to the server, which applies the admin's FLAG/BLOCK setting.
 */
let lastMockReadingAt = 0;
const mockListeners = new Set<() => void>();
/** A mocked reading keeps the device flagged for this long after the last one. */
export const MOCK_READING_WINDOW_MS = 30 * 60 * 1000;

export function recordLocationReading(mocked: boolean): void {
  if (!mocked) {
    // A genuine fix means no mock provider is feeding the app any more.
    const wasMocked = lastMockReadingAt > 0;
    lastMockReadingAt = 0;
    if (wasMocked) mockListeners.forEach((fn) => fn());
    return;
  }
  lastMockReadingAt = Date.now();
  mockListeners.forEach((fn) => fn());
}

export function recentMockLocationDetected(now: number = Date.now()): boolean {
  return lastMockReadingAt > 0 && now - lastMockReadingAt < MOCK_READING_WINDOW_MS;
}

export function onMockLocationDetected(fn: () => void): () => void {
  mockListeners.add(fn);
  return () => mockListeners.delete(fn);
}

