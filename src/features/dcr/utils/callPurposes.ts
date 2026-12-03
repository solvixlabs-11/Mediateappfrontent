/**
 * Visit call purposes. Every visit - doctor, chemist or stockist - is one of exactly three kinds of call:
 * Group, Regular or Reminder. Only the wording differs by customer type.
 */
export type CallPurposeKey = "GROUP" | "REGULAR" | "REMINDER";
export type VisitCustomerType = "DOCTOR" | "CHEMIST" | "STOCKIST";

export interface CallPurposeDef {
  key: CallPurposeKey;
  /** Unique one/two letter code shown on the card. */
  code: string;
  title: string;
  description: string;
  icon: "users" | "gift" | "bell" | "shopping-bag" | "truck" | "repeat" | "clipboard";
}

const DOCTOR: CallPurposeDef[] = [
  { key: "GROUP", code: "G", title: "Group Promotional Call", description: "Promote products to several doctors together", icon: "users" },
  { key: "REGULAR", code: "R", title: "Regular Sample Call", description: "Routine visit with samples and product detailing", icon: "gift" },
  { key: "REMINDER", code: "PR", title: "Prescription Reminder Call", description: "Follow up on prescriptions already committed", icon: "bell" },
];

const CHEMIST: CallPurposeDef[] = [
  { key: "GROUP", code: "G", title: "Group Call", description: "Joint call with other reps or staff at the store", icon: "users" },
  { key: "REGULAR", code: "R", title: "Regular Call", description: "Routine store visit - stock, orders and availability", icon: "shopping-bag" },
  { key: "REMINDER", code: "RM", title: "Reminder Call", description: "Follow up on pending orders, supply or payment", icon: "bell" },
];

const STOCKIST: CallPurposeDef[] = [
  { key: "GROUP", code: "G", title: "Group Call", description: "Joint call with other reps or staff", icon: "users" },
  { key: "REGULAR", code: "R", title: "Regular Call", description: "Routine visit - stock position and orders", icon: "truck" },
  { key: "REMINDER", code: "RM", title: "Reminder Call", description: "Follow up on pending orders, supply or payment", icon: "bell" },
];

export const CALL_PURPOSES: Record<VisitCustomerType, CallPurposeDef[]> = {
  DOCTOR,
  CHEMIST,
  STOCKIST,
};

export const DEFAULT_CALL_PURPOSE: CallPurposeKey = "REGULAR";

export function callPurposeLabel(type: VisitCustomerType, key: CallPurposeKey): string {
  return CALL_PURPOSES[type].find((p) => p.key === key)?.title ?? "Call";
}
