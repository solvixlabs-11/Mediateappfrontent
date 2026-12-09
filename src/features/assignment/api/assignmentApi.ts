import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";

export type AssignmentStatusDto = components["schemas"]["AssignmentStatus"];

export const assignmentApi = {
  /** The signed-in user's manager / territory assignment and field-readiness. */
  getMine: async (): Promise<AssignmentStatusDto> => {
    const res = await apiClient.get<AssignmentStatusDto>("/api/v1/hierarchy/me");
    return res.data;
  },
};
