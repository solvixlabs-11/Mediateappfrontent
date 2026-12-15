import { resolveWorkingWithManager, UNAVAILABLE_TEXT, workingWithPayload } from "../workingWith";

describe("resolveWorkingWithManager", () => {
  it("returns the MR's assigned manager from /hierarchy/me", () => {
    const r = resolveWorkingWithManager({
      reasons: [],
      manager: { id: 7, name: "Meera Manager", reg_code: "MGR001" },
      territory: { name: "Pune City" },
      parent_territory: { name: "Pune Region" },
    });
    expect(r).toEqual({
      kind: "manager",
      manager: { id: 7, name: "Meera Manager", regCode: "MGR001", territory: "Pune Region" },
    });
  });

  it("still offers the manager when only the territory is pending", () => {
    const r = resolveWorkingWithManager({ reasons: ["NO_TERRITORY"], manager: { id: 7, name: "Meera" } });
    expect(r.kind).toBe("manager");
  });

  it("offers nobody when there is no manager or the manager is inactive", () => {
    expect(resolveWorkingWithManager({ reasons: ["NO_MANAGER"], manager: null })).toEqual({
      kind: "unavailable",
      reason: "NO_MANAGER",
    });
    expect(
      resolveWorkingWithManager({ reasons: ["MANAGER_INACTIVE"], manager: { id: 7, name: "Old Manager" } }),
    ).toEqual({ kind: "unavailable", reason: "MANAGER_INACTIVE" });
    // Admins get no manager at all.
    expect(resolveWorkingWithManager({ reasons: [] }).kind).toBe("unavailable");
    expect(resolveWorkingWithManager(null).kind).toBe("unavailable");
    expect(UNAVAILABLE_TEXT.NO_MANAGER).toMatch(/independent call/);
  });
});

describe("workingWithPayload", () => {
  it("sends a joint call with the manager id only when the manager is selected", () => {
    expect(workingWithPayload({ id: 7, name: "Meera", regCode: null, territory: null })).toEqual({
      visit_type: "JOINT_WITH_MANAGER",
      joint_manager_id: 7,
    });
    expect(workingWithPayload(null)).toEqual({ visit_type: "INDEPENDENT", joint_manager_id: null });
  });
});
