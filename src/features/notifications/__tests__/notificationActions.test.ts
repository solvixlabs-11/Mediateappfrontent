import {
  belongsToTab,
  canAct,
  cardDetailLines,
  notificationTarget,
  statusBadge,
  type NotificationActionDto,
} from "../utils";
import { ROUTES } from "../../../navigation/routes";

const action = (over: Partial<NotificationActionDto> = {}): NotificationActionDto => ({
  kind: "LEAVE",
  role: "APPROVER",
  entity_id: 41,
  status: "PENDING",
  can_act: true,
  label: "Leave request",
  requester_name: "Asha Verma",
  fields: [
    { label: "Leave type", value: "Casual" },
    { label: "Dates", value: "05 Jan 2027" },
    { label: "Days", value: "1" },
    { label: "Reason", value: "Family function" },
  ],
  ...over,
});
const note = (a?: NotificationActionDto) => ({ action: a });

describe("which notifications can be acted on", () => {
  it("only pending requests the server says the user may decide", () => {
    expect(canAct(note(action()))).toBe(true);
    expect(canAct(note(action({ can_act: false })))).toBe(false);
    expect(canAct(note(undefined))).toBe(false);
  });
});

describe("tabs", () => {
  const pending = note(action());
  const decidedByMe = note(action({ status: "APPROVED", can_act: false }));
  const aboutMine = note(action({ role: "REQUESTER", status: "APPROVED", can_act: false, requester_name: "Me" }));
  const general = note(undefined);

  it("Received: waiting for me and general notices, not requests already decided", () => {
    expect(belongsToTab(pending, "Received")).toBe(true);
    expect(belongsToTab(general, "Received")).toBe(true);
    expect(belongsToTab(aboutMine, "Received")).toBe(true);
    expect(belongsToTab(decidedByMe, "Received")).toBe(false);
  });

  it("Resolved: anything about a request that has been decided; pending ones are not", () => {
    expect(belongsToTab(decidedByMe, "Resolved")).toBe(true);
    expect(belongsToTab(aboutMine, "Resolved")).toBe(true);
    expect(belongsToTab(pending, "Resolved")).toBe(false);
    expect(belongsToTab(general, "Resolved")).toBe(false);
  });

  it("Applied: notifications about my own requests", () => {
    expect(belongsToTab(aboutMine, "Applied")).toBe(true);
    expect(belongsToTab(pending, "Applied")).toBe(false);
    expect(belongsToTab(general, "Applied")).toBe(false);
  });

  it("approving moves an item from Received to Resolved", () => {
    const before = note(action());
    const after = note(action({ status: "APPROVED", can_act: false }));
    expect([belongsToTab(before, "Received"), belongsToTab(before, "Resolved")]).toEqual([true, false]);
    expect([belongsToTab(after, "Received"), belongsToTab(after, "Resolved")]).toEqual([false, true]);
  });
});

describe("status badge and card lines", () => {
  it("shows the real status, nothing for general notices", () => {
    expect(statusBadge(note(action()))).toEqual({ text: "Pending", tone: "pending" });
    expect(statusBadge(note(action({ status: "APPROVED" })))).toEqual({ text: "Approved", tone: "approved" });
    expect(statusBadge(note(action({ status: "REJECTED" })))).toEqual({ text: "Rejected", tone: "rejected" });
    expect(statusBadge(note(action({ status: "CLOSED" })))).toEqual({ text: "Updated", tone: "neutral" });
    expect(statusBadge(note(undefined))).toBeNull();
  });

  it("the card shows the first few detail lines", () => {
    expect(cardDetailLines(action())).toEqual(["Leave type: Casual", "Dates: 05 Jan 2027", "Days: 1"]);
  });
});

describe("where a notification opens", () => {
  const plan = action({ kind: "TOURPLAN", entity_id: 9, label: "Tour Plan" });

  it("a Tour Plan opens Team Plans on that plan", () => {
    expect(notificationTarget(note(plan))).toEqual({ route: ROUTES.TeamTourPlans, params: { planId: 9 } });
  });

  it("a leave opens the Approvals inbox on that request", () => {
    expect(notificationTarget(note(action()))).toEqual({ route: ROUTES.ApprovalsInbox, params: { focusId: 41 } });
  });

  it("an area change opens Team Plans, where its list is", () => {
    const change = action({ kind: "CHANGE_REQUEST", entity_id: 5, label: "Area change request" });
    expect(notificationTarget(note(change))).toEqual({ route: ROUTES.TeamTourPlans, params: { changeId: 5 } });
  });

  it("an already decided request still opens, so the approver can see the whole thing", () => {
    expect(notificationTarget(note({ ...plan, status: "APPROVED", can_act: false }))?.route).toBe(ROUTES.TeamTourPlans);
  });

  it("my own requests and general notices open the message sheet, not another screen", () => {
    expect(notificationTarget(note(action({ role: "REQUESTER", status: "APPROVED", can_act: false })))).toBeNull();
    expect(notificationTarget(note(undefined))).toBeNull();
  });
});

jest.mock("@expo/vector-icons", () => ({ Feather: "Feather", Ionicons: "Ionicons" }));

describe("notification time", () => {
  const { getRelativeTime } = require("../components/NotificationCard");

  it("reads a server time without a zone as UTC, so it is not off by 5h30 on an IST phone", () => {
    const now = Date.now();
    const fiveMinAgoUtcNaive = new Date(now - 5 * 60 * 1000).toISOString().replace("Z", "");
    expect(getRelativeTime(fiveMinAgoUtcNaive)).toBe("5 min ago");
    expect(getRelativeTime(new Date(now - 2 * 3600 * 1000).toISOString())).toBe("2 hours ago");
  });
});
