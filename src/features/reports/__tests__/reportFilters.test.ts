import { buildReportFilters, indianFinancialYear, type ReportSchemaField } from "../utils/reportFilters";

const fields: ReportSchemaField[] = [
  { name: "month", type: "month", required: true },
  { name: "year", type: "year", required: true },
  { name: "date_range", type: "date_range", required: true },
  { name: "filter", type: "select", options: ["ALL", "ACTIVE", "INACTIVE"], default: "ACTIVE" },
  { name: "employees", type: "multi_select", source: "employees" },
  { name: "states", type: "multi_select", source: "states" },
  { name: "fy", type: "financial_year" },
];

describe("buildReportFilters", () => {
  const params = { from_date: "2026-11-01", to_date: "2026-11-30", mr_id: 7, status: "inactive" };

  it("supplies every field the backend marks mandatory (regression: 'Filter Month is mandatory')", () => {
    const f = buildReportFilters(fields, params);
    expect(f.month).toBe(11);
    expect(f.year).toBe(2026);
    expect(f.date_range).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("maps the picked MR and status, matching options case-insensitively", () => {
    const f = buildReportFilters(fields, params);
    expect(f.employees).toEqual([7]);
    expect(f.filter).toBe("INACTIVE");
  });

  it("uses schema defaults when the app has no matching control", () => {
    const f = buildReportFilters(fields, { from_date: "2026-11-01", to_date: "2026-11-30" });
    expect(f.filter).toBe("ACTIVE");
    expect(f.employees).toBeUndefined();
    expect(f.states).toBeUndefined();
  });

  it("derives the Indian financial year", () => {
    expect(indianFinancialYear("2026-11-05")).toBe("2026-2027");
    expect(indianFinancialYear("2027-02-10")).toBe("2026-2027");
    expect(buildReportFilters(fields, params).fy).toBe("2026-2027");
  });

  it("falls back to today when no dates were chosen", () => {
    const f = buildReportFilters(fields, {}, new Date(2026, 5, 15));
    expect(f.month).toBe(6);
    expect(f.date_range).toEqual({ from: "2026-06-15", to: "2026-06-15" });
  });
});

import { toPickerSchema } from "../utils/reportFilters";

describe("single employee select", () => {
  it("sends the picked MR id for a select backed by employees (e.g. MR daily punching)", () => {
    const f = buildReportFilters([{ name: "employee", type: "select", source: "employees", required: true }], { mr_id: 12 });
    expect(f.employee).toBe(12);
  });
});

describe("toPickerSchema", () => {
  it("derives picker flags from backend fields so required employee reports are usable", () => {
    const s = toPickerSchema({
      fields: [
        { name: "date_range", type: "date_range", required: true },
        { name: "employee", type: "select", source: "employees", required: true },
      ],
    });
    expect(s.mr_picker).toBe(true);
    expect(s.mr_required).toBe(true);
    expect(s.date_range).toBe(true);
    expect(s.territory_picker).toBe(false);
  });

  it("exposes status options and leaves legacy flag schemas untouched", () => {
    const v3 = toPickerSchema({ fields: [{ name: "filter", type: "select", options: ["ALL", "ACTIVE"] }] });
    expect(v3.status_picker).toBe(true);
    expect(v3.status_options).toEqual(["ALL", "ACTIVE"]);
    expect(toPickerSchema({ mr_picker: true })).toEqual({ mr_picker: true });
  });
});

describe("named select filters", () => {
  const fields: ReportSchemaField[] = [
    { name: "customer_type", type: "select", options: ["DOCTOR_CHEMIST", "DOCTOR", "CHEMIST"], default: "DOCTOR_CHEMIST" },
    { name: "month", type: "month" },
    { name: "year", type: "year" },
  ];
  it("passes a picked value through when it is one of the field's options", () => {
    const f = buildReportFilters(fields, { from_date: "2026-11-03", customer_type: "chemist" });
    expect(f).toEqual({ customer_type: "CHEMIST", month: 11, year: 2026 });
  });
  it("falls back to the default for an unknown value", () => {
    const f = buildReportFilters(fields, { from_date: "2026-11-03", customer_type: "HOSPITAL" });
    expect(f.customer_type).toBe("DOCTOR_CHEMIST");
  });
});
