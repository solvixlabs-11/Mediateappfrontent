import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useCallback } from "react";
import { reportsApi, ReportCatalogItem } from "../api/reportsApi";
import { reportsStorage, RecentExportItem } from "../services/reportsStorage";
import { getReportErrorMessage } from "../utils/reportErrors";
import { sortGroupNames } from "../utils/reportStatus";

export interface GroupedReports {
  groupName: string;
  items: ReportCatalogItem[];
}

export function useReportsCatalog() {
  const [searchQuery, setSearchQuery] = useState("");
  const [recentExports, setRecentExports] = useState<RecentExportItem[]>([]);

  const catalogQuery = useQuery({
    queryKey: ["reports", "catalog"],
    queryFn: async () => {
      const res = await reportsApi.getCatalog();
      return res;
    },
    staleTime: 5 * 60 * 1000,
  });

  const loadRecentExports = useCallback(async () => {
    const recents = await reportsStorage.getRecentExports();
    setRecentExports(recents);
  }, []);

  const reports = useMemo(() => {
    const raw =
      catalogQuery.data?.reports && catalogQuery.data.reports.length > 0
        ? catalogQuery.data.reports
        : catalogQuery.data?.items || [];

    return raw.map((item) => ({
      ...item,
      title: item.title || item.name || item.key,
      description: item.description || "",
      is_ready:
        item.is_ready !== undefined
          ? item.is_ready
          : item.status === "AVAILABLE" || item.status === "NOW",
    }));
  }, [catalogQuery.data]);
  const scopeLabel = catalogQuery.data?.scope_label || "Your scope";
  const userRole = catalogQuery.data?.role || "";

  // Group names ordering:
  // Master Lists, Attendance and Daily Work, Visits, Doctor Analysis, Plans & HR, Specialty & Corporate, Other
  const groupedReports = useMemo(() => {
    const filtered = reports.filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      );
    });

    const groupsMap = new Map<string, ReportCatalogItem[]>();

    filtered.forEach((report) => {
      const g = report.group || "Other";
      if (!groupsMap.has(g)) {
        groupsMap.set(g, []);
      }
      groupsMap.get(g)!.push(report);
    });

    const result: GroupedReports[] = [];
    sortGroupNames([...groupsMap.keys()]).forEach((groupName) => {
      const items = groupsMap.get(groupName) ?? [];
      if (items.length > 0) {
        // Ready reports first, then "coming soon", each in the server's sort order
        const ordered = [...items].sort((a, b) => {
          const ra = a.is_ready === false || a.status === "COMING_SOON" ? 1 : 0;
          const rb = b.is_ready === false || b.status === "COMING_SOON" ? 1 : 0;
          return ra - rb || (a.sort_order ?? 0) - (b.sort_order ?? 0);
        });
        result.push({ groupName, items: ordered });
      }
    });

    return result;
  }, [reports, searchQuery]);

  return {
    isLoading: catalogQuery.isLoading,
    isError: catalogQuery.isError,
    error: catalogQuery.error,
    errorMessage: catalogQuery.error ? getReportErrorMessage(catalogQuery.error) : null,
    refetch: catalogQuery.refetch,
    scopeLabel,
    userRole,
    searchQuery,
    setSearchQuery,
    groupedReports,
    recentExports,
    loadRecentExports,
  };
}
