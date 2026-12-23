// P1-8: masters are kept on the phone (local SQLite key/value table) for the signed-in user, with a version check.
const mockKv: Record<string, unknown> = {};
jest.mock("../../../shared/services/localKv", () => ({
  localKv: {
    get: jest.fn(async (k: string) => (k in mockKv ? JSON.parse(JSON.stringify(mockKv[k])) : null)),
    set: jest.fn(async (k: string, v: unknown) => {
      mockKv[k] = JSON.parse(JSON.stringify(v));
    }),
    remove: jest.fn(async (k: string) => {
      delete mockKv[k];
    }),
  },
}));
const mockAuth: { user: { id: number } | null } = { user: { id: 7 } };
jest.mock("../../auth/store", () => ({ useAuthStore: { getState: () => mockAuth } }));

const mockBulk = jest.fn();
const mockTerritories = jest.fn();
jest.mock("../api/mastersApi", () => ({ mastersApi: { getBulkDropdowns: () => mockBulk() } }));
jest.mock("../../territories/api/territoriesApi", () => ({ territoriesApi: { getMyTerritories: () => mockTerritories() } }));

import { MASTERS_CACHE_KEY, MASTERS_CACHE_VERSION, MASTERS_TTL_MS, useMasterStore } from "../store";

const SPEC = { id: 1, code: "CARD", name: "Cardiology" };
const BULK = { specializations: [SPEC], customer_categories: [], visit_priorities: [], states: [] };
const TERR = [{ id: 3, name: "Pune East" }];
const savedCopy = (over: Record<string, unknown> = {}) => ({
  v: MASTERS_CACHE_VERSION,
  ownerId: 7,
  savedAt: Date.now(),
  data: { specializations: [{ id: 9, code: "OLD", name: "Saved" }], customerCategories: [], visitPriorities: [], states: [], territories: TERR },
  ...over,
});
const state = () => useMasterStore.getState();

beforeEach(async () => {
  for (const k of Object.keys(mockKv)) delete mockKv[k];
  mockAuth.user = { id: 7 };
  mockBulk.mockReset().mockResolvedValue(BULK);
  mockTerritories.mockReset().mockResolvedValue(TERR);
  await state().resetMasters();
});

it("first start without a saved copy: downloads, then saves it for this user", async () => {
  await state().fetchMasters();
  expect(mockBulk).toHaveBeenCalledTimes(1);
  expect(state().specializations).toEqual([SPEC]);
  const saved = mockKv[MASTERS_CACHE_KEY] as { v: number; ownerId: number; data: { territories: unknown } };
  expect(saved.v).toBe(MASTERS_CACHE_VERSION);
  expect(saved.ownerId).toBe(7);
  expect(saved.data.territories).toEqual(TERR);
});

it("app restart with a recent saved copy: shown at once, no download", async () => {
  mockKv[MASTERS_CACHE_KEY] = savedCopy();
  await state().fetchMasters();
  expect(mockBulk).not.toHaveBeenCalled();
  expect(state().specializations[0].name).toBe("Saved");
  expect(state().territories).toEqual(TERR);
});

it("older saved copy: shown, then replaced by a fresh download", async () => {
  mockKv[MASTERS_CACHE_KEY] = savedCopy({ savedAt: Date.now() - MASTERS_TTL_MS - 1 });
  await state().fetchMasters();
  expect(mockBulk).toHaveBeenCalledTimes(1);
  expect(state().specializations).toEqual([SPEC]);
});

it("older saved copy + offline: the saved masters stay usable", async () => {
  mockKv[MASTERS_CACHE_KEY] = savedCopy({ savedAt: Date.now() - MASTERS_TTL_MS - 1 });
  mockBulk.mockRejectedValue(new Error("Network Error"));
  await state().fetchMasters();
  expect(state().specializations[0].name).toBe("Saved");
  expect(state().error).toBe("Network Error");
});

it("another user's copy is never used", async () => {
  mockKv[MASTERS_CACHE_KEY] = savedCopy({ ownerId: 99 });
  await state().fetchMasters();
  expect(mockBulk).toHaveBeenCalledTimes(1);
  expect(state().specializations).toEqual([SPEC]);
});

it("a copy in an older format (version check) is ignored and replaced", async () => {
  mockKv[MASTERS_CACHE_KEY] = savedCopy({ v: MASTERS_CACHE_VERSION - 1 });
  await state().fetchMasters();
  expect(mockBulk).toHaveBeenCalledTimes(1);
  expect((mockKv[MASTERS_CACHE_KEY] as { v: number }).v).toBe(MASTERS_CACHE_VERSION);
});

it("forced (first sync after sign-in, admin edits): always downloads", async () => {
  mockKv[MASTERS_CACHE_KEY] = savedCopy();
  await state().fetchMasters(true);
  expect(mockBulk).toHaveBeenCalledTimes(1);
  expect(state().specializations).toEqual([SPEC]);
});

it("the in-memory 30-minute cache still applies after the first load", async () => {
  await state().fetchMasters();
  await state().fetchMasters();
  expect(mockBulk).toHaveBeenCalledTimes(1);
});

it("an answer that arrives after the user changed is dropped (not shown, not saved)", async () => {
  let release!: (v: unknown) => void;
  mockBulk.mockReturnValue(new Promise((r) => (release = r)));
  const pending = state().fetchMasters();
  await Promise.resolve();
  mockAuth.user = { id: 8 };
  release(BULK);
  await pending;
  expect(state().specializations).toEqual([]);
  expect(mockKv[MASTERS_CACHE_KEY]).toBeUndefined();
});

it("sign-out forgets the saved copy", async () => {
  await state().fetchMasters();
  await state().resetMasters(true);
  expect(mockKv[MASTERS_CACHE_KEY]).toBeUndefined();
  expect(state().specializations).toEqual([]);
  expect(state().lastFetchedAt).toBeNull();
});
