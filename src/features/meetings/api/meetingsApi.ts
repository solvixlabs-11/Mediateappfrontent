import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";
import type { MeetingFieldDef, MeetingPayload, MeetingTab } from "../utils/meetings";

export interface MeetingTypeDto {
  value: string;
  label: string;
  can_create: boolean;
  fields: MeetingFieldDef[];
}

export type MeetingDto = components["schemas"]["MeetingResponse"];
export type MeetingSummaryDto = components["schemas"]["MeetingSummaryResponse"];

export const meetingsApi = {
  getTypes: async (): Promise<MeetingTypeDto[]> => {
    const res = await apiClient.get<MeetingTypeDto[]>("/api/v1/meetings/types");
    return res.data;
  },

  getSummary: async (): Promise<MeetingSummaryDto> => {
    const res = await apiClient.get<MeetingSummaryDto>("/api/v1/meetings/summary");
    return res.data;
  },

  list: async (tab: MeetingTab, search?: string): Promise<MeetingDto[]> => {
    const params: Record<string, string | number> = { page: 1, page_size: 100 };
    if (tab !== "ALL") params.status = tab;
    if (search?.trim()) params.search = search.trim();
    const res = await apiClient.get<MeetingDto[]>("/api/v1/meetings", { params });
    return res.data;
  },

  create: async (payload: MeetingPayload): Promise<MeetingDto> => {
    const res = await apiClient.post<MeetingDto>("/api/v1/meetings", payload);
    return res.data;
  },

  submit: async (id: number): Promise<MeetingDto> => {
    const res = await apiClient.post<MeetingDto>(`/api/v1/meetings/${id}/submit`);
    return res.data;
  },

  decide: async (id: number, decision: "approve" | "reject", remarks?: string): Promise<MeetingDto> => {
    const res = await apiClient.post<MeetingDto>(`/api/v1/meetings/${id}/${decision}`, undefined, {
      params: remarks?.trim() ? { remarks: remarks.trim() } : undefined,
    });
    return res.data;
  },
};
