/**
 * Single source of truth for all route names across the Mediate MR Mobile App.
 * Follows Rule M-18 and Frontend Spec Section 3.1 & 3.2.
 */
export const ROUTES = {
  // Auth & Session
  Splash: "Splash",
  Auth: "Auth",
  Login: "Login",

  // Main Tabs Root
  AppTabs: "AppTabs",

  // MR Role Stacks & Screens
  MrHome: "MrHome",
  MrActivityDetail: "MrActivityDetail",
  CheckIn: "CheckIn",
  AttendanceHistory: "AttendanceHistory",
  TodayPlan: "TodayPlan",
  PlanVisit: "PlanVisit",
  Customers: "Customers",
  CustomerDetail: "CustomerDetail",
  CustomerForm: "CustomerForm",
  Nearby: "Nearby",
  DcrList: "DcrList",
  DcrForm: "DcrForm",
  Deviation: "Deviation",
  DoctorVisit: "DoctorVisit",
  NewDoctorVisit: "NewDoctorVisit",
  ChemistVisit: "ChemistVisit",
  NewChemistVisit: "NewChemistVisit",
  StockistVisit: "StockistVisit",
  NewStockistVisit: "NewStockistVisit",
  LiveTracking: "LiveTracking",
  PostCall: "PostCall",
  FollowUps: "FollowUps",
  TourList: "TourList",
  TourPlanner: "TourPlanner",
  MonthlyTourPlan: "MonthlyTourPlan",
  TeamTourPlans: "TeamTourPlans",
  Meetings: "Meetings",
  RouteMap: "RouteMap",
  LeaveList: "LeaveList",
  LeaveApply: "LeaveApply",
  MyRequests: "MyRequests",
  PermissionsSecurity: "PermissionsSecurity",

  // Manager Role Stacks & Screens
  ManagerHome: "ManagerHome",
  TeamList: "TeamList",
  TeamAttendance: "TeamAttendance",
  ApprovalsInbox: "ApprovalsInbox",
  TeamReview: "TeamReview",
  ApprovalDetail: "ApprovalDetail",

  // Admin Role Stacks & Screens
  AdminHome: "AdminHome",
  UsersList: "UsersList",
  UserForm: "UserForm",
  AssignManager: "AssignManager",
  Masters: "Masters",
  Territories: "Territories",
  ApprovalMatrix: "ApprovalMatrix",
  GeofenceSettings: "GeofenceSettings",

  // Reports & Analytics Stacks & Screens
  ReportsCatalog: "ReportsCatalog",
  ReportFilters: "ReportFilters",
  ReportResult: "ReportResult",

  // Common / Shared
  Profile: "Profile",
  Notifications: "Notifications",
  More: "More",
  ComingSoon: "ComingSoon",
} as const;

export type RouteName = (typeof ROUTES)[keyof typeof ROUTES];
