import { apiClient } from "../../../api/client";

export type ReviewEntityType = "ATTENDANCE" | "VISIT";
export type ReviewDecision = "APPROVED" | "REJECTED";

export interface ReviewRecordDto {
  id: number;
  entity_type: ReviewEntityType;
  entity_id: number;
  owner_id: number;
  reviewer_id: number;
  decision: ReviewDecision;
  comments: string | null;
  created_at: string;
}

export interface ReviewStatusDto {
  entity_id: number;
  decision: ReviewDecision | null;
}

/** Approve/reject of an MR's attendance or visit. The server limits a Manager to their assigned MRs. */
export const reviewsApi = {
  decide: async (
    entityType: ReviewEntityType,
    entityId: number,
    decision: ReviewDecision,
    comments?: string,
  ): Promise<ReviewRecordDto> => {
    const res = await apiClient.post<ReviewRecordDto>(
      `/api/v1/approvals/reviews/${entityType}/${entityId}/decision`,
      { decision, comments: comments?.trim() || undefined },
    );
    return res.data;
  },

  statuses: async (entityType: ReviewEntityType, ids: number[]): Promise<ReviewStatusDto[]> => {
    if (ids.length === 0) return [];
    const res = await apiClient.get<ReviewStatusDto[]>("/api/v1/approvals/reviews/status", {
      params: { entity_type: entityType, ids: ids.slice(0, 200).join(",") },
    });
    return res.data;
  },
};
