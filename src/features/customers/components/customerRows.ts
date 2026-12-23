import { formatDoctorName } from "../../../shared/utils/doctorName";
import type { ChemistDto, DoctorDto, HospitalDto, NearbyCustomerDto, StockistDto } from "../api/customersApi";
import type { CustomerCardData } from "./CustomerCard";

export type CustomerTab = "DOCTORS" | "CHEMISTS" | "HOSPITALS" | "STOCKISTS" | "NEARBY";
export type CustomerRow = DoctorDto | ChemistDto | HospitalDto | StockistDto | NearbyCustomerDto;

/** What a customer list row shows (moved unchanged from CustomersHomeScreen so rows can be memoized). */
export function toCustomerCardData(tab: CustomerTab, item: CustomerRow): CustomerCardData {
  if (tab === "DOCTORS") {
    const doc = item as DoctorDto;
    return {
      id: doc.id,
      type: "DOCTOR",
      code: doc.code,
      name: formatDoctorName(doc.full_name),
      subheading: doc.qualification
        ? `${doc.qualification} • ${doc.specialization || "General"}`
        : doc.specialization || "General",
      badgeLabel: `Tier ${doc.category}`,
      address: doc.address || doc.clinic_name,
      phone: doc.phone,
    };
  }
  if (tab === "CHEMISTS") {
    const chm = item as ChemistDto;
    return {
      id: chm.id,
      type: "CHEMIST",
      code: chm.code,
      name: chm.shop_name,
      subheading: `Contact: ${chm.contact_person || "Pharmacist"}`,
      badgeLabel: "Pharmacy",
      address: chm.address,
      phone: chm.phone,
    };
  }
  if (tab === "HOSPITALS") {
    const hosp = item as HospitalDto;
    return {
      id: hosp.id,
      type: "HOSPITAL",
      code: hosp.code,
      name: hosp.name,
      subheading: hosp.bed_count ? `${hosp.bed_count} Beds • ${hosp.type}` : hosp.type,
      badgeLabel: hosp.type,
      address: hosp.address,
      phone: hosp.phone,
    };
  }
  if (tab === "STOCKISTS") {
    const st = item as StockistDto;
    return {
      id: st.id,
      type: "STOCKIST",
      code: st.code,
      name: st.agency_name,
      subheading: `Credit: ${st.credit_days} days • ${st.contact_person || ""}`,
      badgeLabel: "Distributor",
      address: st.address,
      phone: st.phone,
    };
  }
  const nb = item as NearbyCustomerDto;
  return {
    id: nb.id,
    type: nb.customer_type,
    name: nb.customer_type === "DOCTOR" ? formatDoctorName(nb.name) : nb.name,
    subheading: nb.category_or_type,
    address: nb.address,
    phone: nb.phone,
    distanceMeters: nb.distance_meters,
    inGeofence: nb.in_geofence,
  };
}

/**
 * List key of a row. The Nearby tab mixes doctors, chemists, hospitals and stockists, whose ids can repeat
 * (doctor 5 and chemist 5), so its key includes the customer type: duplicate keys make the list reuse the wrong row.
 */
export function customerRowKey(tab: CustomerTab, item: CustomerRow): string {
  if (tab === "NEARBY") return `NEARBY-${(item as NearbyCustomerDto).customer_type}-${item.id}`;
  return `${tab}-${item.id}`;
}
