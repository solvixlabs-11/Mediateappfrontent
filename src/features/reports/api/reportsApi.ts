import { apiClient } from "../../../api/client";
import { components } from "../../../api/schema";
import { buildReportFilters, type ReportSchemaField } from "../utils/reportFilters";

export type ReportColumn = components["schemas"]["ReportColumn"];

export interface ReportFilterSchema {
  date_range?: boolean;
  mr_picker?: boolean;
  mr_required?: boolean;
  manager_picker?: boolean;
  territory_picker?: boolean;
  customer_type_picker?: boolean;
  status_picker?: boolean;
  status_options?: string[];
  specialization_picker?: boolean;
  category_picker?: boolean;
  category_options?: string[];
  active_picker?: boolean;
  work_type_picker?: boolean;
  visit_type_picker?: boolean;
  verified_picker?: boolean;
  deviation_type_picker?: boolean;
  days_not_seen_picker?: boolean;
  [key: string]: unknown;
}

export interface ReportCatalogItem {
  key: string;
  title: string;
  name?: string;
  group: string;
  description: string;
  filter_schema: ReportFilterSchema;
  available_formats?: string[];
  formats?: string[];
  status: string;
  is_ready?: boolean;
  coming_soon_reason?: string | null;
  report_number?: number | null;
  allowed_roles?: string[];
  sort_order?: number;
}

export interface ReportCatalogResponse {
  role?: string;
  groups?: string[];
  reports: ReportCatalogItem[];
  items?: ReportCatalogItem[];
  total?: number;
  scope_label?: string;
}

export interface ReportMeta {
  key?: string;
  report_key?: string;
  title?: string;
  group?: string;
  filters?: Record<string, unknown>;
  scope_label?: string;
  user_scope?: string;
  generated_at?: string;
  columns?: ReportColumn[];
  total_records?: number;
  landscape?: boolean;
  /** Second header line per column key (e.g. the weekday under a date column). */
  sub_header?: Record<string, string> | null;
  /** Grand-total row over all matching rows, keyed like `rows`. */
  total_row?: Record<string, unknown> | null;
  [key: string]: unknown;
}

export interface ReportResponse {
  meta?: ReportMeta;
  columns: ReportColumn[];
  summary?: Record<string, unknown>;
  items: Record<string, unknown>[];
  rows?: Record<string, unknown>[];
  total: number;
  total_records?: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export type ReportsDashboardDto = components["schemas"]["ReportsDashboardResponse"];
export type ReportsSummaryDto = components["schemas"]["ReportsSummaryResponse"];
export type MRPerformanceDto = components["schemas"]["MRPerformanceReportItem"];
export type CustomerCoverageDto = components["schemas"]["CustomerCoverageReportItem"];

export interface ReportQueryParams {
  from_date?: string;
  to_date?: string;
  start_date?: string;
  end_date?: string;
  mr_id?: number | null;
  manager_id?: number | null;
  territory_id?: number | null;
  customer_type?: string | null;
  status?: string | null;
  specialization?: string | null;
  category?: string | null;
  active?: boolean | null;
  work_type?: string | null;
  visit_type?: string | null;
  verified?: boolean | null;
  deviation_type?: string | null;
  days_not_seen?: number | null;
  /** Server-side search across all rows of the report. */
  search?: string | null;
  page?: number;
  page_size?: number;
}

export const reportsApi = {
  /** Fetch accessible reports catalog for caller's role */
  getCatalog: async (): Promise<ReportCatalogResponse> => {
    // The catalog is paged on the server (20 by default): ask for all of the caller's reports at once.
    const res = await apiClient.get<ReportCatalogResponse>("/api/v1/reports", { params: { page_size: 100 } });
    return res.data;
  },

  /** Report definition (including its schema-driven filter fields). */
  getDefinition: async (key: string): Promise<{ filter_schema?: { fields?: ReportSchemaField[] } }> => {
    const res = await apiClient.get(`/api/v1/reports/${encodeURIComponent(key)}`);
    return res.data;
  },

  /**
   * Run a report through the schema-driven endpoint. The legacy GET /reports/{key} now only returns the
   * report *definition*, so rows must come from POST /reports/{key}/run.
   */
  getReport: async (key: string, params: ReportQueryParams = {}): Promise<ReportResponse> => {
    const definition = await reportsApi.getDefinition(key);
    const filters = buildReportFilters(definition.filter_schema?.fields ?? [], params);
    const page = params.page ?? 1;
    const pageSize = params.page_size ?? 25;
    const res = await apiClient.post<{
      meta: ReportMeta;
      summary: Record<string, unknown>;
      columns: ReportColumn[];
      rows: Record<string, unknown>[];
      total: number;
      page: number;
      page_size: number;
    }>(`/api/v1/reports/${encodeURIComponent(key)}/run`, {
      filters,
      page,
      page_size: pageSize,
      ...(params.search?.trim() ? { search: params.search.trim() } : {}),
    });
    const d = res.data;
    return {
      meta: d.meta,
      columns: d.columns,
      summary: d.summary,
      items: d.rows,
      rows: d.rows,
      total: d.total,
      total_records: d.total,
      page: d.page,
      page_size: d.page_size,
      total_pages: Math.max(1, Math.ceil(d.total / Math.max(1, d.page_size))),
    };
  },

  /** Download an export (xlsx/pdf) as bytes via the POST endpoint, which accepts structured filters. */
  exportReport: async (
    key: string,
    format: "xlsx" | "pdf",
    params: ReportQueryParams = {},
    options?: { signal?: AbortSignal; onProgress?: (fraction: number) => void },
  ): Promise<ArrayBuffer> => {
    const definition = await reportsApi.getDefinition(key);
    const filters = buildReportFilters(definition.filter_schema?.fields ?? [], params);
    const res = await apiClient.post<ArrayBuffer>(
      `/api/v1/reports/${encodeURIComponent(key)}/export`,
      { filters },
      {
        params: { format },
        responseType: "arraybuffer",
        timeout: 120000,
        signal: options?.signal,
        onDownloadProgress: (e) => {
          if (e.total && options?.onProgress) options.onProgress(e.loaded / e.total);
        },
      },
    );
    return res.data;
  },

  /** Fetch dashboard reports KPIs */
  getDashboardReports: async (params?: {
    start_date?: string;
    end_date?: string;
  }): Promise<ReportsDashboardDto> => {
    const res = await apiClient.get<ReportsDashboardDto>("/api/v1/reports/dashboard", { params });
    return res.data;
  },
};
