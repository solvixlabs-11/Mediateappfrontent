import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";

export type DeviationDto = components["schemas"]["DeviationResponse"];
export type DeviationCreatePayload = components["schemas"]["DeviationCreateRequest"];

export const deviationsApi = {
  create: async (payload: DeviationCreatePayload): Promise<DeviationDto> => {
    const res = await apiClient.post<DeviationDto>("/api/v1/deviations", payload);
    return res.data;
  },

  list: async (params?: { status?: string; limit?: number }): Promise<DeviationDto[]> => {
    const res = await apiClient.get<DeviationDto[]>("/api/v1/deviations", { params });
    return res.data;
  },
};
