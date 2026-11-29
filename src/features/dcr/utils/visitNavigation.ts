import { ROUTES } from "../../../navigation/routes";

export interface VisitRouteTarget {
  screen:
    | typeof ROUTES.DoctorVisit
    | typeof ROUTES.ChemistVisit
    | typeof ROUTES.StockistVisit
    | typeof ROUTES.DcrForm;
  params: {
    initialPlannedVisitId?: number;
    initialCustomerId?: number;
    initialCustomerType?: string;
  };
}

/**
 * Resolve the category-specific visit screen and route params for a customer type.
 */
export function getVisitRouteTarget(
  customerType?: string | null,
  options?: { plannedVisitId?: number; customerId?: number }
): VisitRouteTarget {
  const typeUpper = (customerType || "").toUpperCase();
  const baseParams = {
    ...(options?.plannedVisitId !== undefined
      ? { initialPlannedVisitId: options.plannedVisitId }
      : {}),
    ...(options?.customerId !== undefined ? { initialCustomerId: options.customerId } : {}),
  };

  if (typeUpper === "DOCTOR") {
    return { screen: ROUTES.DoctorVisit, params: baseParams };
  }
  if (typeUpper === "CHEMIST") {
    return { screen: ROUTES.ChemistVisit, params: baseParams };
  }
  if (typeUpper === "STOCKIST") {
    return { screen: ROUTES.StockistVisit, params: baseParams };
  }
  return {
    screen: ROUTES.DcrForm,
    params: {
      ...baseParams,
      ...(customerType ? { initialCustomerType: customerType } : {}),
    },
  };
}
