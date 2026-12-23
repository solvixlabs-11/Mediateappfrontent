/**
 * Home screen layout per role: which tiles each role sees, in which section, and where each one goes.
 *
 * Kept free of React Native imports so the role rules can be unit-tested. The Home screen renders these
 * sections and sends every tap through `homeTileTarget`, so a tile's destination lives in one place.
 * Labels here are UI copy (navigation), not business data.
 */
import { ROUTES } from "../../../navigation/routes";

export type HomeRole = "MR" | "MANAGER" | "ADMIN";

export function toHomeRole(role: string | null | undefined): HomeRole {
  const upper = (role || "MR").toUpperCase();
  if (upper === "ADMIN" || upper === "ERP ADMIN") return "ADMIN";
  if (upper === "MANAGER") return "MANAGER";
  return "MR";
}

export type HomeTileKey =
  // Visits (need an open shift)
  | "doctor_visit"
  | "chemist_visit"
  | "stockist_visit"
  | "new_doctor_visit"
  | "new_chemist_visit"
  | "new_stockist_visit"
  // Hub
  | "tasks"
  | "approvals"
  | "customers"
  | "my_team"
  | "reports"
  | "profile"
  // Team / Admin
  | "live_overview"
  | "users"
  | "masters"
  | "live_tracker"
  | "team_plans"
  | "tour_plans"
  // Field tools
  | "deviation"
  | "meeting"
  | "monthly_plan"
  | "leave"
  | "route_map"
  | "std_route"
  | "sms"
  | "induction";

export type HomeTone = "navy" | "blue" | "teal" | "orange" | "purple" | "red" | "green";

export interface HomeIconSpec {
  family: "feather" | "mci";
  name: string;
}

export interface HomeTile {
  key: HomeTileKey;
  title: string;
  subtitle?: string;
  icon: HomeIconSpec;
  tone: HomeTone;
  a11y: string;
}

export type HomeSection =
  | { id: "visits"; kind: "visits"; title: string }
  | {
      id: string;
      kind: "spotlight";
      title: string;
      tile: HomeTile;
      /** Tiles under the spotlight card, laid out like a hub grid. */
      tiles: HomeTile[];
      rows: number[];
    }
  | {
      id: string;
      kind: "hub";
      title: string;
      tiles: HomeTile[];
      /** Tiles per row, the last value repeats: [2, 3] = two wide cards, then rows of three. */
      rows: number[];
    }
  | {
      id: string;
      kind: "tools";
      title: string;
      tiles: HomeTile[];
      /** Shown only after "See all" (kept from the old Admin "More" section). */
      extraTiles: HomeTile[];
    };

export type HomeTarget =
  | { kind: "navigate"; route: string; params?: Record<string, unknown>; requiresShift: boolean }
  | { kind: "modal"; modal: "sms" | "induction"; requiresShift: boolean };

// Tiles that only work during an open shift (same list the old Home gated on).
const SHIFT_REQUIRED: ReadonlySet<HomeTileKey> = new Set<HomeTileKey>([
  "deviation",
  "doctor_visit",
  "new_doctor_visit",
  "chemist_visit",
  "new_chemist_visit",
  "stockist_visit",
  "new_stockist_visit",
  "meeting",
  "induction",
]);

/** Where a tile goes. Tab names ("Approvals", "Team", ...) resolve to the tab or the root-stack alias. */
export function homeTileTarget(key: HomeTileKey, role: HomeRole): HomeTarget {
  const requiresShift = SHIFT_REQUIRED.has(key);
  const go = (route: string, params?: Record<string, unknown>): HomeTarget =>
    params ? { kind: "navigate", route, params, requiresShift } : { kind: "navigate", route, requiresShift };

  switch (key) {
    case "doctor_visit":
      return go(ROUTES.DoctorVisit);
    case "chemist_visit":
      return go(ROUTES.ChemistVisit);
    case "stockist_visit":
      return go(ROUTES.StockistVisit);
    case "new_doctor_visit":
      return go(ROUTES.NewDoctorVisit);
    case "new_chemist_visit":
      return go(ROUTES.NewChemistVisit);
    case "new_stockist_visit":
      return go(ROUTES.NewStockistVisit);
    case "tasks":
      return go("Tasks");
    case "approvals":
      return go("Approvals");
    case "customers":
      return go("Customers");
    case "my_team":
      return go("Team");
    case "reports":
      return go(ROUTES.ReportsCatalog);
    case "profile":
      return go("More");
    case "live_overview":
      return go(ROUTES.AdminHome);
    case "users":
      return go("Users");
    case "masters":
      return go("Masters");
    case "live_tracker":
      return go(ROUTES.LiveTracking);
    case "team_plans":
      return go(ROUTES.TeamTourPlans);
    case "tour_plans":
      // The old Tour Planner is retired: Admin reviews Monthly Tour Plans, everyone else plans their own month.
      return go(role === "ADMIN" ? ROUTES.TeamTourPlans : ROUTES.MonthlyTourPlan);
    case "deviation":
      return go(ROUTES.Deviation);
    case "meeting":
      return go(ROUTES.Meetings);
    case "monthly_plan":
      return go(ROUTES.MonthlyTourPlan);
    case "leave":
      return go(ROUTES.LeaveList);
    case "route_map":
      return go(ROUTES.RouteMap);
    case "std_route":
      return go(ROUTES.ReportFilters, { reportKey: "route_master", reportTitle: "Route Master" });
    case "sms":
      return { kind: "modal", modal: "sms", requiresShift };
    case "induction":
      return { kind: "modal", modal: "induction", requiresShift };
  }
}

const fe = (name: string): HomeIconSpec => ({ family: "feather", name });
const mci = (name: string): HomeIconSpec => ({ family: "mci", name });

/** The tile catalogue. A role picks from it; `approvals` is worded per role. */
function tile(key: HomeTileKey, role: HomeRole): HomeTile {
  switch (key) {
    case "doctor_visit":
      return { key, title: "Doctor Visit", subtitle: "Log a doctor call", icon: mci("stethoscope"), tone: "navy", a11y: "Start a doctor visit" };
    case "chemist_visit":
      return { key, title: "Chemist Visit", icon: mci("pill"), tone: "teal", a11y: "Start a chemist visit" };
    case "stockist_visit":
      return { key, title: "Stockist Visit", icon: fe("box"), tone: "orange", a11y: "Start a stockist visit" };
    case "new_doctor_visit":
      return { key, title: "New Doctor", icon: fe("plus"), tone: "navy", a11y: "Visit a new doctor" };
    case "new_chemist_visit":
      return { key, title: "New Chemist", icon: fe("plus"), tone: "teal", a11y: "Visit a new chemist" };
    case "new_stockist_visit":
      return { key, title: "New Stockist", icon: fe("plus"), tone: "orange", a11y: "Visit a new stockist" };
    case "tasks":
      return { key, title: "Tasks", subtitle: "Assignments & follow-ups", icon: mci("format-list-checks"), tone: "blue", a11y: "Open Tasks and Follow-ups" };
    case "approvals":
      return role === "MR"
        ? { key, title: "My Requests", subtitle: "Leave & tour status", icon: mci("calendar-check-outline"), tone: "blue", a11y: "Open My Requests" }
        : { key, title: "Approvals", subtitle: "Approve & reject", icon: fe("check-circle"), tone: "blue", a11y: "Open Approvals" };
    case "customers":
      return {
        key,
        title: "Customers",
        subtitle: role === "MR" ? "Doctors & chemists" : "Doctors, chemists & stockists",
        icon: fe("users"),
        tone: "blue",
        a11y: "Open Customers Directory",
      };
    case "my_team":
      return { key, title: "My Team", subtitle: "Roster & staff", icon: fe("user-check"), tone: "teal", a11y: "Open My Team" };
    case "reports":
      return { key, title: "Reports", subtitle: "Analytics & stats", icon: fe("bar-chart-2"), tone: "blue", a11y: "Open Reports" };
    case "profile":
      return { key, title: "Profile", subtitle: "Account & settings", icon: mci("account-circle-outline"), tone: "blue", a11y: "Open Profile and Settings" };
    case "live_overview":
      return { key, title: "Live Overview", subtitle: "Field KPIs & MR status", icon: fe("activity"), tone: "navy", a11y: "Open Admin Live Overview" };
    case "users":
      return { key, title: "Users", subtitle: "Staff & roles", icon: fe("users"), tone: "purple", a11y: "Open Users Management" };
    case "masters":
      return { key, title: "Masters", subtitle: "Doctors & HQ", icon: fe("layers"), tone: "orange", a11y: "Open Admin Masters" };
    case "live_tracker":
      return {
        key,
        title: "Live Tracker",
        subtitle: role === "ADMIN" ? "All MR locations" : "Team locations",
        icon: fe("navigation"),
        tone: "teal",
        a11y: "Open Live Field Tracking",
      };
    case "team_plans":
      return { key, title: "Team Plans", subtitle: "Review tour plans", icon: fe("calendar"), tone: "orange", a11y: "Open Team Tour Plans" };
    case "tour_plans":
      return { key, title: "Tour Plans", subtitle: "Monthly plans", icon: fe("calendar"), tone: "green", a11y: "Review Monthly Tour Plans" };
    case "deviation":
      return { key, title: "Deviation", icon: fe("alert-triangle"), tone: "red", a11y: "Open Deviation" };
    case "meeting":
      return { key, title: "Meeting", icon: fe("users"), tone: "purple", a11y: "Open Meetings" };
    case "monthly_plan":
      return { key, title: "Monthly Plan", icon: fe("calendar"), tone: "green", a11y: "Open Monthly Tour Plan" };
    case "leave":
      return { key, title: "Leave", icon: mci("calendar-remove-outline"), tone: "red", a11y: "Open Leave" };
    case "route_map":
      return { key, title: "Route Map", icon: fe("map"), tone: "teal", a11y: "Open Route Map" };
    case "std_route":
      return { key, title: "Std Route", icon: fe("share-2"), tone: "purple", a11y: "Open Standard Route Chart" };
    case "sms":
      return { key, title: "SMS", icon: fe("message-square"), tone: "navy", a11y: "Open SMS Broadcast" };
    case "induction":
      return { key, title: "Induction", icon: fe("award"), tone: "orange", a11y: "Open Induction" };
  }
}

export const VISIT_TILES = {
  primary: "doctor_visit",
  secondary: ["chemist_visit", "stockist_visit"],
  addNew: ["new_doctor_visit", "new_chemist_visit", "new_stockist_visit"],
} as const satisfies { primary: HomeTileKey; secondary: readonly HomeTileKey[]; addNew: readonly HomeTileKey[] };

/** One tile from the catalogue (also used by Live Overview's quick links). */
export function homeTile(key: HomeTileKey, role: HomeRole): HomeTile {
  return tile(key, role);
}

/** The sections of the Home screen for a role, top to bottom (the attendance card and stats sit above them). */
export function buildHomeLayout(role: HomeRole): HomeSection[] {
  const t = (keys: HomeTileKey[]) => keys.map((k) => tile(k, role));
  const visits: HomeSection = { id: "visits", kind: "visits", title: "Start a visit" };

  if (role === "MR") {
    return [
      visits,
      { id: "hub", kind: "hub", title: "Workspace Hub", tiles: t(["tasks", "approvals", "customers", "reports", "profile"]), rows: [2, 3] },
      {
        id: "tools",
        kind: "tools",
        title: "Field tools",
        tiles: t(["deviation", "meeting", "monthly_plan", "leave", "route_map", "std_route"]),
        extraTiles: [],
      },
    ];
  }

  if (role === "MANAGER") {
    return [
      { id: "team", kind: "hub", title: "Team desk", tiles: t(["approvals", "my_team", "team_plans", "live_tracker"]), rows: [2] },
      visits,
      { id: "hub", kind: "hub", title: "Workspace Hub", tiles: t(["tasks", "customers", "reports", "profile"]), rows: [2] },
      {
        id: "tools",
        kind: "tools",
        title: "Field tools",
        tiles: t(["deviation", "meeting", "monthly_plan", "leave", "route_map", "std_route"]),
        extraTiles: [],
      },
    ];
  }

  return [
    {
      id: "console",
      kind: "spotlight",
      title: "Admin console",
      tile: tile("live_overview", role),
      tiles: t(["users", "masters", "approvals", "live_tracker", "tour_plans", "my_team"]),
      rows: [3],
    },
    visits,
    { id: "hub", kind: "hub", title: "Workspace Hub", tiles: t(["tasks", "reports", "profile"]), rows: [3] },
    {
      id: "tools",
      kind: "tools",
      title: "Field tools",
      tiles: t(["deviation", "meeting", "leave", "route_map", "std_route"]),
      extraTiles: t(["sms", "induction"]),
    },
  ];
}

/** Every tile a role can reach from Home (visits included), for checks and tests. */
export function allHomeTiles(role: HomeRole): HomeTileKey[] {
  const keys: HomeTileKey[] = [];
  for (const section of buildHomeLayout(role)) {
    if (section.kind === "visits") keys.push(VISIT_TILES.primary, ...VISIT_TILES.secondary, ...VISIT_TILES.addNew);
    else if (section.kind === "spotlight") keys.push(section.tile.key, ...section.tiles.map((x) => x.key));
    else if (section.kind === "hub") keys.push(...section.tiles.map((x) => x.key));
    else keys.push(...section.tiles.map((x) => x.key), ...section.extraTiles.map((x) => x.key));
  }
  return keys;
}

/** Splits tiles into rows following a pattern such as [2, 3] (the last count repeats). */
export function chunkRows<T>(items: readonly T[], pattern: readonly number[]): T[][] {
  const rows: T[][] = [];
  let i = 0;
  let r = 0;
  while (i < items.length) {
    const size = Math.max(1, pattern[Math.min(r, pattern.length - 1)] ?? 1);
    rows.push(items.slice(i, i + size));
    i += size;
    r += 1;
  }
  return rows;
}
