// P3-15: the customer list rows were moved into a memoized component. The row content must be exactly what the
// screen built before, and the Nearby tab's keys must be unique across customer types.
import { customerRowKey, toCustomerCardData, type CustomerRow } from "../components/customerRows";

const row = (o: Record<string, unknown>) => o as unknown as CustomerRow;

describe("row content (unchanged from the old inline renderer)", () => {
  it("doctor", () => {
    const doc = row({
      id: 5, code: "D5", full_name: "dr. Asha Rao", qualification: "MBBS", specialization: "Cardiology",
      category: "A", address: null, clinic_name: "Heart Clinic", phone: "98",
    });
    expect(toCustomerCardData("DOCTORS", doc)).toEqual({
      id: 5, type: "DOCTOR", code: "D5", name: "Dr. Asha Rao", subheading: "MBBS • Cardiology",
      badgeLabel: "Tier A", address: "Heart Clinic", phone: "98",
    });
    const noQual = row({ id: 6, full_name: "B", qualification: null, specialization: null, category: "B" });
    expect(toCustomerCardData("DOCTORS", noQual).subheading).toBe("General");
  });

  it("chemist", () => {
    expect(
      toCustomerCardData("CHEMISTS", row({ id: 7, code: "C7", shop_name: "Care Pharma", contact_person: null, address: "MG Rd", phone: "1" }))
    ).toEqual({
      id: 7, type: "CHEMIST", code: "C7", name: "Care Pharma", subheading: "Contact: Pharmacist",
      badgeLabel: "Pharmacy", address: "MG Rd", phone: "1",
    });
  });

  it("hospital", () => {
    expect(
      toCustomerCardData("HOSPITALS", row({ id: 8, code: "H8", name: "City Hospital", bed_count: 120, type: "Private", address: "X", phone: "2" }))
    ).toEqual({
      id: 8, type: "HOSPITAL", code: "H8", name: "City Hospital", subheading: "120 Beds • Private",
      badgeLabel: "Private", address: "X", phone: "2",
    });
    expect(toCustomerCardData("HOSPITALS", row({ id: 9, name: "N", bed_count: 0, type: "Govt" })).subheading).toBe("Govt");
  });

  it("stockist", () => {
    expect(
      toCustomerCardData("STOCKISTS", row({ id: 10, code: "S10", agency_name: "Om Agencies", credit_days: 30, contact_person: "Ravi", address: "Y", phone: "3" }))
    ).toEqual({
      id: 10, type: "STOCKIST", code: "S10", name: "Om Agencies", subheading: "Credit: 30 days • Ravi",
      badgeLabel: "Distributor", address: "Y", phone: "3",
    });
  });

  it("nearby", () => {
    expect(
      toCustomerCardData("NEARBY", row({
        id: 11, customer_type: "DOCTOR", name: "Meena", category_or_type: "A", address: "Z", phone: "4",
        distance_meters: 120, in_geofence: true,
      }))
    ).toEqual({
      id: 11, type: "DOCTOR", name: "Dr. Meena", subheading: "A", address: "Z", phone: "4",
      distanceMeters: 120, inGeofence: true,
    });
    expect(toCustomerCardData("NEARBY", row({ id: 12, customer_type: "CHEMIST", name: "Shop" })).name).toBe("Shop");
  });
});

describe("list keys", () => {
  it("Nearby: a doctor and a chemist with the same id get different keys", () => {
    const doc = row({ id: 5, customer_type: "DOCTOR" });
    const chem = row({ id: 5, customer_type: "CHEMIST" });
    expect(customerRowKey("NEARBY", doc)).not.toBe(customerRowKey("NEARBY", chem));
  });

  it("other tabs keep the old key format", () => {
    expect(customerRowKey("DOCTORS", row({ id: 5 }))).toBe("DOCTORS-5");
    expect(customerRowKey("STOCKISTS", row({ id: 9 }))).toBe("STOCKISTS-9");
  });
});
