import { newClientUuid } from "../clientUuid";

describe("newClientUuid", () => {
  it("is prefixed and fits the backend's client_uuid column", () => {
    const id = newClientUuid("att-in");
    expect(id.startsWith("att-in-")).toBe(true);
    expect(id.length).toBeLessThanOrEqual(64);
  });

  it("returns a different key for each new attempt, even within the same millisecond", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newClientUuid("att-in")));
    expect(ids.size).toBe(200);
  });
});
