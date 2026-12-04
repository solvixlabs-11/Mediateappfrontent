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
  icon: "users" | "bell" | "shopping-bag" | "truck" | "repeat" | "clipboard";
}

const DOCTOR: CallPurposeDef[] = [
  { key: "GROUP", code: "G", title: "Group Call", description: "Joint call with several doctors together", icon: "users" },
  { key: "REGULAR", code: "R", title: "Regular Call", description: "Routine visit to the doctor", icon: "clipboard" },
  { key: "REMINDER", code: "PR", title: "Prescription Reminder Call", description: "Follow up on prescriptions already committed", icon: "bell" },
];

const CHEMIST: CallPurposeDef[] = [
  { key: "GROUP", code: "G", title: "Group Call", description: "Joint call with other reps or staff at the store", icon: "users" },
  { key: "REGULAR", code: "R", title: "Regular Call", description: "Routine visit to the store", icon: "shopping-bag" },
  { key: "REMINDER", code: "RM", title: "Reminder Call", description: "Follow up on a previous visit", icon: "bell" },
];

const STOCKIST: CallPurposeDef[] = [
  { key: "GROUP", code: "G", title: "Group Call", description: "Joint call with other reps or staff", icon: "users" },
  { key: "REGULAR", code: "R", title: "Regular Call", description: "Routine visit to the stockist", icon: "truck" },
  { key: "REMINDER", code: "RM", title: "Reminder Call", description: "Follow up on a previous visit", icon: "bell" },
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
