import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";

export type ApprovalRequestDto = components["schemas"]["ApprovalRequestResponse"];
export type ApprovalDecisionPayload = components["schemas"]["ApprovalDecisionRequest"];

export const approvalsApi = {
  getPendingCount: async (): Promise<number> => {
    const res = await apiClient.get<{ pending_count: number }>("/api/v1/approvals/pending-count");
    return res.data.pending_count;
  },

  /** PENDING = awaiting a decision; HISTORY = recently decided (within the caller's visibility). */
  getInbox: async (scope: "PENDING" | "HISTORY" = "PENDING"): Promise<ApprovalRequestDto[]> => {
    const res = await apiClient.get<ApprovalRequestDto[]>("/api/v1/approvals/inbox", {
      params: { scope },
    });
    return res.data;
  },

  /** Newest first; pass `limit`/`offset` for one page (P1-10). */
  getMyRequests: async (page?: { limit: number; offset: number }): Promise<ApprovalRequestDto[]> => {
    const res = await apiClient.get<ApprovalRequestDto[]>("/api/v1/approvals/my-requests", { params: page });
    return res.data;
  },

  processDecision: async (
    requestId: number,
    payload: ApprovalDecisionPayload
  ): Promise<ApprovalRequestDto> => {
    const res = await apiClient.post<ApprovalRequestDto>(
      `/api/v1/approvals/${requestId}/decision`,
      payload
    );
    return res.data;
  },
};

