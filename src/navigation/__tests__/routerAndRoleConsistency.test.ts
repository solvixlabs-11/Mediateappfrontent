import { ROUTES } from "../routes";
import { getVisitRouteTarget } from "../../features/dcr/utils/visitNavigation";

describe("Mobile Router & Role Consistency", () => {
  test("getVisitRouteTarget routes customer types to category-specific visit screens", () => {
    expect(getVisitRouteTarget("DOCTOR", { customerId: 12, plannedVisitId: 5 })).toEqual({
      screen: ROUTES.DoctorVisit,
      params: { initialCustomerId: 12, initialPlannedVisitId: 5 },
    });

    expect(getVisitRouteTarget("chemist", { customerId: 21 })).toEqual({
      screen: ROUTES.ChemistVisit,
      params: { initialCustomerId: 21 },
    });

    expect(getVisitRouteTarget("STOCKIST", { customerId: 33 })).toEqual({
      screen: ROUTES.StockistVisit,
      params: { initialCustomerId: 33 },
    });

    expect(getVisitRouteTarget("HOSPITAL", { customerId: 44 })).toEqual({
      screen: ROUTES.DcrForm,
      params: { initialCustomerId: 44, initialCustomerType: "HOSPITAL" },
    });

    expect(getVisitRouteTarget(undefined)).toEqual({
      screen: ROUTES.DcrForm,
      params: {},
    });
  });

  test("ROUTES defines all canonical visit, nearby, and admin routes without collisions", () => {
    expect(ROUTES.Nearby).toBe("Nearby");
    expect(ROUTES.DoctorVisit).toBe("DoctorVisit");
    expect(ROUTES.ChemistVisit).toBe("ChemistVisit");
    expect(ROUTES.StockistVisit).toBe("StockistVisit");
    expect(ROUTES.AdminHome).toBe("AdminHome");
  });
});
