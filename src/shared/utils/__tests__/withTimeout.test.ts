import { withTimeout } from "../location";

jest.mock("expo-location", () => ({}));

describe("withTimeout", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("resolves with the value when the promise settles in time", async () => {
    await expect(withTimeout(Promise.resolve(7), 1000, new Error("late"))).resolves.toBe(7);
  });

  it("rejects with the given error when the promise never settles", async () => {
    const pending = withTimeout(new Promise<number>(() => {}), 1000, new Error("late"));
    const assertion = expect(pending).rejects.toThrow("late");
    jest.advanceTimersByTime(1001);
    await assertion;
  });

  it("passes through the original rejection", async () => {
    await expect(withTimeout(Promise.reject(new Error("denied")), 1000, new Error("late"))).rejects.toThrow("denied");
  });
});
