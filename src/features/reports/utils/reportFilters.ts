import type { ReportQueryParams } from "../api/reportsApi";

/** One entry of the backend (catalog v3) `filter_schema.fields` list. */
export interface ReportSchemaField {
  name: string;
  label?: string;
  type: string;
  required?: boolean;
  options?: string[];
  default?: unknown;
  source?: string;
  at_least_one?: boolean;
}

export function indianFinancialYear(isoDate: string): string {
  const [y, m] = isoDate.split("-").map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${start + 1}`;
}

function todayIso(now: Date): string {
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mm}-${dd}`;
}

/**
 * Translates the mobile filter screen's flat parameters into the `filters` object the backend's
 * schema-driven reports expect (`POST /reports/{key}/run`). Fields the app has no control for fall back
 * to the schema default so the request is valid; the server remains the authority on scope.
 */
export function buildReportFilters(
  fields: ReportSchemaField[],
  params: ReportQueryParams,
  now: Date = new Date(),
): Record<string, unknown> {
  const from = params.from_date || params.start_date || todayIso(now);
  const to = params.to_date || params.end_date || from;
  const filters: Record<string, unknown> = {};

  for (const f of fields) {
    switch (f.type) {
      case "date_range":
        filters[f.name] = { from, to };
        break;
      case "date":
        filters[f.name] = to;
        break;
      case "month":
        filters[f.name] = Number(from.slice(5, 7));
        break;
      case "year":
        filters[f.name] = Number(from.slice(0, 4));
        break;
      case "financial_year":
        filters[f.name] = f.default ?? indianFinancialYear(from);
        break;
      case "select": {
        if (f.source === "employees" && params.mr_id) {
          filters[f.name] = params.mr_id;
          break;
        }
        const byName = (params as Record<string, unknown>)[f.name];
        const wanted =
          f.name === "status" || f.name === "filter"
            ? params.status
            : typeof byName === "string" && byName
            ? byName
            : null;
        const match = wanted ? f.options?.find((o) => o.toLowerCase() === String(wanted).toLowerCase()) : undefined;
        if (match !== undefined) filters[f.name] = match;
        else if (f.default !== undefined) filters[f.name] = f.default;
        break;
      }
      case "multi_select": {
        if (f.source === "employees" && params.mr_id) filters[f.name] = [params.mr_id];
        else if (f.source === "territories" && params.territory_id) filters[f.name] = [params.territory_id];
        else if (f.default !== undefined) filters[f.name] = f.default;
        break;
      }
      default:
        if (f.default !== undefined) filters[f.name] = f.default;
    }
  }
  return filters;
}

/**
 * Backend (catalog v3) schemas describe `fields`; the filter screen still drives its pickers from simple
 * flags. This derives those flags so employee / territory / status pickers appear for the reports that need
 * them. Legacy flag-style schemas pass through untouched.
 */
export function toPickerSchema(schema: unknown): Record<string, unknown> {
  const raw = (schema ?? {}) as { fields?: ReportSchemaField[] } & Record<string, unknown>;
  if (!Array.isArray(raw.fields)) return raw;

  const fields = raw.fields;
  const employeeField = fields.find((f) => f.source === "employees");
  const statusField = fields.find(
    (f) => f.type === "select" && (f.name === "status" || f.name === "filter") && f.options?.length,
  );
  const hasRange = fields.some((f) => ["date_range", "date", "month", "year"].includes(f.type));

  return {
    ...raw,
    date_range: hasRange,
    mr_picker: !!employeeField,
    mr_required: !!employeeField?.required || !!employeeField?.at_least_one,
    territory_picker: fields.some((f) => f.source === "territories"),
    status_picker: !!statusField,
    status_options: statusField?.options,
  };
}
