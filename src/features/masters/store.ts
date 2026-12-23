import { create } from "zustand";
import { BulkDropdownsDto, MasterItemDto, StateDto, mastersApi } from "./api/mastersApi";
import { TerritoryDto, territoriesApi } from "../territories/api/territoriesApi";
import { localKv } from "../../shared/services/localKv";
import { useAuthStore } from "../auth/store";

/** Masters are fresh for 30 minutes (in memory as before, and now also across app restarts). */
export const MASTERS_TTL_MS = 30 * 60 * 1000;
/** Raise when the saved shape changes: an older copy on the phone is then ignored and re-downloaded. */
export const MASTERS_CACHE_VERSION = 1;
export const MASTERS_CACHE_KEY = "masters_cache";

interface MasterData {
  specializations: MasterItemDto[];
  customerCategories: MasterItemDto[];
  visitPriorities: MasterItemDto[];
  states: StateDto[];
  territories: TerritoryDto[];
}

/** What is saved on the phone (local SQLite key/value table): one copy, for one user. */
interface PersistedMasters {
  v: number;
  ownerId: number;
  savedAt: number;
  data: MasterData;
}

interface MasterStoreState extends MasterData {
  isLoading: boolean;
  lastFetchedAt: number | null;
  error: string | null;

  fetchMasters: (force?: boolean) => Promise<void>;
  /** Forget the masters in memory (the signed-in user changed); with `forgetSaved`, also the copy on the phone. */
  resetMasters: (forgetSaved?: boolean) => Promise<void>;
  getSpecializationName: (codeOrName?: string | null) => string;
  getCategoryName: (code?: string | null) => string;
}

const EMPTY: MasterData = {
  specializations: [],
  customerCategories: [],
  visitPriorities: [],
  states: [],
  territories: [],
};

const signedInUserId = (): number | null => useAuthStore.getState().user?.id ?? null;

/** The saved copy, only if it has the current format and belongs to this user (never another user's territories). */
async function readSaved(ownerId: number): Promise<PersistedMasters | null> {
  try {
    const saved = await localKv.get<PersistedMasters>(MASTERS_CACHE_KEY);
    if (!saved || saved.v !== MASTERS_CACHE_VERSION || saved.ownerId !== ownerId) return null;
    if (typeof saved.savedAt !== "number" || !saved.data) return null;
    return saved;
  } catch {
    return null; // storage problem: just download as before
  }
}

export const useMasterStore = create<MasterStoreState>((set, get) => ({
  ...EMPTY,
  isLoading: false,
  lastFetchedAt: null,
  error: null,

  fetchMasters: async (force = false) => {
    const { lastFetchedAt, isLoading } = get();
    // Cache for 30 minutes unless forced
    const now = Date.now();
    if (!force && lastFetchedAt && now - lastFetchedAt < MASTERS_TTL_MS) {
      return;
    }
    if (isLoading) return;

    const ownerId = signedInUserId();
    set({ isLoading: true, error: null });

    // First use after an app start: show the copy saved on the phone at once. A copy younger than the TTL is
    // used as is (no download, like the in-memory cache); an older one is shown while a fresh one downloads.
    if (!force && lastFetchedAt === null && ownerId !== null) {
      const saved = await readSaved(ownerId);
      if (saved && signedInUserId() === ownerId) {
        set({ ...saved.data, lastFetchedAt: saved.savedAt });
        if (Date.now() - saved.savedAt < MASTERS_TTL_MS) {
          set({ isLoading: false });
          return;
        }
      }
    }

    try {
      const [bulk, territories] = await Promise.all([
        mastersApi.getBulkDropdowns(),
        territoriesApi.getMyTerritories().catch(() => [] as TerritoryDto[]),
      ]);

      const uniqueTerritories = (territories || []).filter(
        (t, index, self) => index === self.findIndex((item) => item.id === t.id)
      );

      if (signedInUserId() !== ownerId) {
        set({ isLoading: false }); // signed out / another user meanwhile: this answer is not theirs
        return;
      }
      const data: MasterData = {
        specializations: bulk.specializations || [],
        customerCategories: bulk.customer_categories || [],
        visitPriorities: bulk.visit_priorities || [],
        states: bulk.states || [],
        territories: uniqueTerritories,
      };
      const fetchedAt = Date.now();
      set({ ...data, isLoading: false, lastFetchedAt: fetchedAt });
      if (ownerId !== null) {
        const copy: PersistedMasters = { v: MASTERS_CACHE_VERSION, ownerId, savedAt: fetchedAt, data };
        localKv.set(MASTERS_CACHE_KEY, copy).catch(() => undefined); // best effort: next start downloads again
      }
    } catch (err: any) {
      set({
        isLoading: false,
        error: err?.response?.data?.message || err.message || "Failed to load master data",
      });
    }
  },

  resetMasters: async (forgetSaved = false) => {
    set({ ...EMPTY, isLoading: false, lastFetchedAt: null, error: null });
    if (forgetSaved) await localKv.remove(MASTERS_CACHE_KEY).catch(() => undefined);
  },

  getSpecializationName: (codeOrName?: string | null) => {
    if (!codeOrName) return "General";
    const found = get().specializations.find(
      (s) => s.code.toLowerCase() === codeOrName.toLowerCase() || s.name.toLowerCase() === codeOrName.toLowerCase()
    );
    return found ? found.name : codeOrName;
  },

  getCategoryName: (code?: string | null) => {
    if (!code) return "Category A";
    const found = get().customerCategories.find(
      (c) => c.code.toLowerCase() === code.toLowerCase() || c.name.toLowerCase() === code.toLowerCase()
    );
    return found ? found.name : `Category ${code}`;
  },
}));

