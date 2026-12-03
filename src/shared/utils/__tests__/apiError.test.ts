import { getApiErrorMessage, isStaleRequestError } from "../apiError";

describe("getApiErrorMessage", () => {
  it("prefers the server detail string", () => {
    expect(getApiErrorMessage({ response: { status: 403, data: { detail: "You cannot decide your own request." } } }, "x")).toBe(
      "You cannot decide your own request.",
    );
  });

  it("uses the first validation message", () => {
    expect(getApiErrorMessage({ response: { status: 422, data: { detail: [{ msg: "Field required" }] } } }, "x")).toBe("Field required");
  });

  it("explains offline and timeout failures", () => {
    expect(getApiErrorMessage({ message: "Network Error" }, "x")).toMatch(/No connection/);
    expect(getApiErrorMessage({ code: "ECONNABORTED" }, "x")).toMatch(/too long/);
  });

  it("falls back when nothing usable is available", () => {
    expect(getApiErrorMessage({ response: { status: 500, data: {} } }, "Something failed")).toBe("Something failed");
  });
});

describe("isStaleRequestError", () => {
  it("flags 404 and 409 only", () => {
    expect(isStaleRequestError({ response: { status: 409 } })).toBe(true);
    expect(isStaleRequestError({ response: { status: 404 } })).toBe(true);
    expect(isStaleRequestError({ response: { status: 403 } })).toBe(false);
  });
});
