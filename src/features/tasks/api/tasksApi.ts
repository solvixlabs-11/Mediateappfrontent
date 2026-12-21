import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";

export type TaskDto = components["schemas"]["TaskResponse"];
export type TaskHistoryDto = components["schemas"]["TaskHistoryResponse"];
export type TaskCreatePayload = components["schemas"]["TaskCreate"];
export type TaskCreateResultDto = components["schemas"]["TaskCreateResponse"];
export type TaskCommentDto = components["schemas"]["TaskCommentResponse"];
export type TaskCommentCreatePayload = components["schemas"]["TaskCommentCreate"];
export type TaskSummaryDto = components["schemas"]["TaskSummaryResponse"];
export type AssignableEmployeeDto = components["schemas"]["AssignableEmployee"];

export interface TaskFilterParams {
  /** mine = assigned to me; assigned = tasks I oversee (Admin / Manager) */
  view?: "mine" | "assigned";
  status?: string;
  priority?: string;
  due_date?: string;
  overdue_only?: boolean;
  today_only?: boolean;
  upcoming_only?: boolean;
  awaiting_my_review?: boolean;
  search?: string;
  skip?: number;
  limit?: number;
}

export const tasksApi = {
  getSummary: async (view?: "mine"): Promise<TaskSummaryDto> => {
    const res = await apiClient.get<TaskSummaryDto>("/api/v1/tasks/summary", { params: view ? { view } : undefined });
    return res.data;
  },

  list: async (params?: TaskFilterParams): Promise<TaskDto[]> => {
    const res = await apiClient.get<TaskDto[]>("/api/v1/tasks", { params });
    return res.data;
  },

  getById: async (id: number): Promise<TaskDto> => {
    const res = await apiClient.get<TaskDto>(`/api/v1/tasks/${id}`);
    return res.data;
  },

  /** Who the signed-in user may assign to (Admin: any active employee; Manager: own MRs; MR: nobody). */
  assignable: async (params?: { role?: string; manager_id?: number; search?: string }): Promise<AssignableEmployeeDto[]> => {
    const res = await apiClient.get<AssignableEmployeeDto[]>("/api/v1/tasks/assignable-employees", { params });
    return res.data;
  },

  create: async (payload: TaskCreatePayload): Promise<TaskCreateResultDto> => {
    const res = await apiClient.post<TaskCreateResultDto>("/api/v1/tasks", payload);
    return res.data;
  },

  // Assignee
  start: async (id: number): Promise<TaskDto> => (await apiClient.post<TaskDto>(`/api/v1/tasks/${id}/start`, {})).data,
  progress: async (id: number, note: string, progress_percent?: number | null): Promise<TaskDto> =>
    (await apiClient.post<TaskDto>(`/api/v1/tasks/${id}/progress`, { note, progress_percent: progress_percent ?? null })).data,
  submit: async (id: number, completion_note: string): Promise<TaskDto> =>
    (await apiClient.post<TaskDto>(`/api/v1/tasks/${id}/submit`, { completion_note })).data,

  // Reviewer (the person who assigned it, or an Admin)
  review: async (id: number, decision: "APPROVED" | "REJECTED", reason?: string): Promise<TaskDto> =>
    (await apiClient.post<TaskDto>(`/api/v1/tasks/${id}/review`, { decision, reason: reason || null })).data,

  // Admin
  cancel: async (id: number, reason: string): Promise<TaskDto> =>
    (await apiClient.post<TaskDto>(`/api/v1/tasks/${id}/cancel`, { reason })).data,
  reopen: async (id: number, reason: string): Promise<TaskDto> =>
    (await apiClient.post<TaskDto>(`/api/v1/tasks/${id}/reopen`, { reason })).data,

  addComment: async (taskId: number, payload: TaskCommentCreatePayload): Promise<TaskCommentDto> => {
    const res = await apiClient.post<TaskCommentDto>(`/api/v1/tasks/${taskId}/comments`, payload);
    return res.data;
  },
};
