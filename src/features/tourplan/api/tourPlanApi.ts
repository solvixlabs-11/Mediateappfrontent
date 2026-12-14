import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";

type S = components["schemas"];
export type PlanOut = S["PlanOut"];
export type PlanSummary = S["PlanSummary"];
export type PlanList = S["PlanList"];
export type EntryOut = S["EntryOut"];
export type AreaRef = S["AreaRef"];
export type PersonRef = S["TourPlanPersonRef"];
export type ReviewerOut = S["ReviewerOut"];
export type MyAreasOut = S["MyAreasOut"];
export type AreaRequestOut = S["AreaRequestOut"];
export type EntryInput = S["EntryInput"];
export type AreaRequestCreate = S["AreaRequestCreate"];
export type PrefillOut = S["PrefillOut"];
export type ChangeRequestOut = S["ChangeRequestOut"];

/**
 * Message for a failed *load*. A 5xx (or a missing route) on these endpoints means the server has not been set up for
 * the new Tour Plan yet (database tables / release not applied), which the employee cannot fix by retrying.
 */
export const loadErrorText = (e: unknown, fallback: string): string => {
  const status = (e as { response?: { status?: number } })?.response?.status;
  if (status === 404 || (typeof status === "number" && status >= 500)) {
    return "Tour Plan is not set up on this server yet. Please contact your administrator.";
  }
  return errorText(e, fallback);
};

const BASE = "/api/v1/tour-plans";

/** The server returns a readable `detail` for every business-rule refusal; show it as is. */
export const errorText = (e: unknown, fallback: string): string => {
  const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === "string" ? detail : fallback;
};

export const tourPlanApi = {
  myAreas: async (): Promise<MyAreasOut> => (await apiClient.get<MyAreasOut>(`${BASE}/my-areas`)).data,
  reviewer: async (): Promise<ReviewerOut> => (await apiClient.get<ReviewerOut>(`${BASE}/me/reviewer`)).data,
  myPlan: async (year: number, month: number): Promise<PlanOut> =>
    (await apiClient.get<PlanOut>(`${BASE}/me/${year}/${month}`)).data,
  savePlan: async (year: number, month: number, entries: EntryInput[]): Promise<PlanOut> =>
    (await apiClient.put<PlanOut>(`${BASE}/me/${year}/${month}`, { entries })).data,
  submitPlan: async (year: number, month: number): Promise<PlanOut> =>
    (await apiClient.post<PlanOut>(`${BASE}/me/${year}/${month}/submit`)).data,
  /** Holidays, weekly offs, approved leave and meetings of the month (suggestions only; nothing is saved). */
  prefill: async (year: number, month: number): Promise<PrefillOut> =>
    (await apiClient.get<PrefillOut>(`${BASE}/me/${year}/${month}/prefill`)).data,
  requestArea: async (body: AreaRequestCreate): Promise<AreaRequestOut> =>
    (await apiClient.post<AreaRequestOut>(`${BASE}/area-requests`, body)).data,
  withdrawAreaRequest: async (id: number): Promise<AreaRequestOut> =>
    (await apiClient.post<AreaRequestOut>(`${BASE}/area-requests/${id}/withdraw`)).data,
  requestChange: async (entryId: number, body: { to_area_id: number; from_area_id?: number | null; reason: string }) =>
    (await apiClient.post(`${BASE}/entries/${entryId}/change-requests`, body)).data,
  // Manager review
  teamPlans: async (params: { year?: number; month?: number; status?: string }): Promise<PlanList> =>
    (await apiClient.get<PlanList>(BASE, { params: { scope: "review", limit: 100, ...params } })).data,
  getPlan: async (id: number): Promise<PlanOut> => (await apiClient.get<PlanOut>(`${BASE}/${id}`)).data,
  approve: async (id: number, remarks?: string): Promise<PlanOut> =>
    (await apiClient.post<PlanOut>(`${BASE}/${id}/approve`, { remarks: remarks ?? null })).data,
  reject: async (id: number, remarks: string): Promise<PlanOut> =>
    (await apiClient.post<PlanOut>(`${BASE}/${id}/reject`, { remarks })).data,
  returnForCorrection: async (id: number, remarks: string): Promise<PlanOut> =>
    (await apiClient.post<PlanOut>(`${BASE}/${id}/return`, { remarks })).data,
  // Area-change requests: an MR's request is decided by the MR's current Manager (or Admin)
  changeRequests: async (status = "PENDING"): Promise<ChangeRequestOut[]> =>
    (await apiClient.get<ChangeRequestOut[]>(`${BASE}/change-requests`, { params: { status, limit: 100 } })).data,
  decideChangeRequest: async (id: number, body: { decision: "APPROVED" | "REJECTED"; remarks?: string }) =>
    (await apiClient.post<ChangeRequestOut>(`${BASE}/change-requests/${id}/decide`, body)).data,
};
