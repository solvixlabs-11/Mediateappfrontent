import { ROUTES } from "../../../navigation/routes";
import {
  allHomeTiles,
  buildHomeLayout,
  chunkRows,
  homeTileTarget,
  toHomeRole,
  type HomeRole,
  type HomeTarget,
} from "../utils/homeLayout";

function describeTarget(t: HomeTarget): string {
  if (t.kind === "modal") return `modal:${t.modal}`;
  return t.params ? `${t.route}:${JSON.stringify(t.params)}` : t.route;
}

function destinations(role: HomeRole): string[] {
  return [...new Set(allHomeTiles(role).map((k) => describeTarget(homeTileTarget(k, role))))].sort();
}

const STD_ROUTE = `${ROUTES.ReportFilters}:${JSON.stringify({ reportKey: "route_master", reportTitle: "Route Master" })}`;
const VISITS = [
  ROUTES.DoctorVisit,
  ROUTES.ChemistVisit,
  ROUTES.StockistVisit,
  ROUTES.NewDoctorVisit,
  ROUTES.NewChemistVisit,
  ROUTES.NewStockistVisit,
];
const FIELD_TOOLS = [ROUTES.Deviation, ROUTES.Meetings, ROUTES.LeaveList, ROUTES.RouteMap, STD_ROUTE];

// What each role could reach from the pre-redesign Home (the call-average stats are rendered by the screen itself).
const EXPECTED: Record<HomeRole, string[]> = {
  MR: [...VISITS, ...FIELD_TOOLS, "Approvals", "Customers", "Tasks", ROUTES.ReportsCatalog, "More", ROUTES.MonthlyTourPlan],
  MANAGER: [
    ...VISITS,
    ...FIELD_TOOLS,
    "Approvals",
    "Team",
    "Customers",
    "Tasks",
    ROUTES.ReportsCatalog,
    "More",
    ROUTES.MonthlyTourPlan,
    ROUTES.TeamTourPlans,
    ROUTES.LiveTracking,
  ],
  ADMIN: [
    ...VISITS,
    ...FIELD_TOOLS,
    ROUTES.AdminHome,
    "Users",
    "Masters",
    ROUTES.LiveTracking,
    "Approvals",
    "Team",
    "Tasks",
    ROUTES.ReportsCatalog,
    "More",
    ROUTES.TeamTourPlans,
    "modal:sms",
    "modal:induction",
  ],
};

describe("Home layout per role", () => {
  test.each(["MR", "MANAGER", "ADMIN"] as HomeRole[])("%s keeps every destination of the old Home, and no others", (role) => {
    expect(destinations(role)).toEqual([...new Set(EXPECTED[role])].sort());
  });

  test("no tile appears twice on one Home", () => {
    for (const role of ["MR", "MANAGER", "ADMIN"] as HomeRole[]) {
      const keys = allHomeTiles(role);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  test("Admin-only tools stay off MR and Manager homes", () => {
    for (const role of ["MR", "MANAGER"] as HomeRole[]) {
      const keys = allHomeTiles(role);
      for (const adminOnly of ["live_overview", "users", "masters", "sms", "induction", "tour_plans"]) {
        expect(keys).not.toContain(adminOnly);
      }
    }
    expect(allHomeTiles("MR")).not.toContain("my_team");
    expect(allHomeTiles("MR")).not.toContain("live_tracker");
    expect(allHomeTiles("MR")).not.toContain("team_plans");
  });

  test("visits, deviation, meeting and induction still need an open shift; the rest do not", () => {
    const gated = ["doctor_visit", "chemist_visit", "stockist_visit", "new_doctor_visit", "new_chemist_visit", "new_stockist_visit", "deviation", "meeting", "induction"];
    for (const role of ["MR", "MANAGER", "ADMIN"] as HomeRole[]) {
      for (const key of allHomeTiles(role)) {
        expect([key, homeTileTarget(key, role).requiresShift]).toEqual([key, gated.includes(key)]);
      }
    }
  });

  test("approvals tile is worded per role", () => {
    const title = (role: HomeRole) => {
      for (const s of buildHomeLayout(role)) {
        const tiles = s.kind === "visits" ? [] : s.kind === "tools" ? [...s.tiles, ...s.extraTiles] : s.tiles;
        const t = tiles.find((x) => x.key === "approvals");
        if (t) return t.title;
      }
      return null;
    };
    expect(title("MR")).toBe("My Requests");
    expect(title("MANAGER")).toBe("Approvals");
    expect(title("ADMIN")).toBe("Approvals");
  });

  test("Admin's SMS and Induction stay behind See all", () => {
    const tools = buildHomeLayout("ADMIN").find((s) => s.kind === "tools");
    expect(tools && tools.kind === "tools" && tools.extraTiles.map((t) => t.key)).toEqual(["sms", "induction"]);
  });

  test("toHomeRole maps ERP ADMIN to ADMIN and unknown roles to MR", () => {
    expect(toHomeRole("ERP ADMIN")).toBe("ADMIN");
    expect(toHomeRole("admin")).toBe("ADMIN");
    expect(toHomeRole("Manager")).toBe("MANAGER");
    expect(toHomeRole(undefined)).toBe("MR");
  });

  test("chunkRows follows the pattern and repeats the last count", () => {
    expect(chunkRows([1, 2, 3, 4, 5], [2, 3])).toEqual([[1, 2], [3, 4, 5]]);
    expect(chunkRows([1, 2, 3, 4, 5, 6, 7], [2])).toEqual([[1, 2], [3, 4], [5, 6], [7]]);
    expect(chunkRows([], [3])).toEqual([]);
  });
});
