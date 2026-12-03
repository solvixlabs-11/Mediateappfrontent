import { useState, useRef } from "react";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { arrayBufferToBase64 } from "../../../shared/utils/base64";
import { useToastStore } from "../../../shared/components/Toast";
import { reportsApi, ReportQueryParams } from "../api/reportsApi";
import { reportsStorage } from "../services/reportsStorage";
import { getReportErrorMessage } from "../utils/reportErrors";

export interface ExportOptions {
  reportKey: string;
  reportTitle: string;
  format: "xlsx" | "pdf";
  params?: ReportQueryParams;
  scopeLabel?: string;
  totalRecords?: number;
}

export function generateExportFileName(
  reportKey: string,
  format: "xlsx" | "pdf",
  fromDate?: string,
  toDate?: string,
  scope = "report"
): string {
  const safeScope = (scope || "report").toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 15);
  const from = fromDate || "start";
  const to = toDate || "end";
  const ext = format === "pdf" ? "pdf" : "xlsx";
  return `${reportKey}_${from}_to_${to}_${safeScope}.${ext}`;
}

export function useReportExport() {
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [currentFileName, setCurrentFileName] = useState<string>("");
  const abortRef = useRef<AbortController | null>(null);
  const showToast = useToastStore((s) => s.showToast);

  const cancelExport = async () => {
    abortRef.current?.abort();
    setIsExporting(false);
    setProgress(0);
    showToast("Export cancelled", "info");
  };

  const downloadAndShare = async (options: ExportOptions): Promise<boolean> => {
    const { reportKey, reportTitle, format, params, scopeLabel, totalRecords } = options;

    const fileName = generateExportFileName(
      reportKey,
      format,
      params?.from_date || params?.start_date,
      params?.to_date || params?.end_date,
      scopeLabel || "export"
    );

    setCurrentFileName(fileName);
    setIsExporting(true);
    setProgress(0.05);

    try {
      // Ensure directory exists in cache
      const reportsDir = `${FileSystem.cacheDirectory}reports/`;
      const dirInfo = await FileSystem.getInfoAsync(reportsDir);
      if (!dirInfo.exists) {
        await FileSystem.makeDirectoryAsync(reportsDir, { intermediates: true });
      }
      const targetFileUri = `${reportsDir}${fileName}`;

      // Structured filters go in a POST body, so fetch the bytes and write the file ourselves
      const controller = new AbortController();
      abortRef.current = controller;
      const bytes = await reportsApi.exportReport(reportKey, format, params, {
        signal: controller.signal,
        onProgress: (p) => setProgress(Math.max(0.1, Math.min(0.95, p))),
      });
      setProgress(0.97);
      await FileSystem.writeAsStringAsync(targetFileUri, arrayBufferToBase64(bytes), {
        encoding: FileSystem.EncodingType.Base64,
      });
      const downloadResult = { uri: targetFileUri };

      setProgress(1.0);

      // Save to recent exports
      await reportsStorage.saveRecentExport({
        report_key: reportKey,
        title: reportTitle,
        format,
        file_name: fileName,
        file_uri: downloadResult.uri,
        exported_at: new Date().toISOString(),
        row_count: totalRecords,
      });

      showToast(`Exported ${fileName} successfully`, "success");

      // Share via system share sheet
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        const mimeType =
          format === "pdf"
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

        await Sharing.shareAsync(downloadResult.uri, {
          mimeType,
          dialogTitle: `Share ${reportTitle} (${format.toUpperCase()})`,
          UTI:
            format === "pdf"
              ? "com.adobe.pdf"
              : "org.openxmlformats.spreadsheetml.sheet",
        });
      }

      setIsExporting(false);
      setProgress(0);
      return true;
    } catch (err: any) {
      setIsExporting(false);
      setProgress(0);
      const friendlyMsg = getReportErrorMessage(err);
      showToast(friendlyMsg, "error");
      return false;
    } finally {
      abortRef.current = null;
    }
  };

  return {
    isExporting,
    progress,
    currentFileName,
    downloadAndShare,
    cancelExport,
  };
}
