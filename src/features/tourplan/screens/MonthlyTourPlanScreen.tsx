import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { colors, radii, shadows, spacing } from "../../../theme";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { KeyboardSafeSheet } from "../../../shared/components/KeyboardSafeSheet";
import { CityDto, StateDto, mastersApi } from "../../masters/api/mastersApi";
import {
  AreaRef,
  EntryInput,
  PlanOut,
  ReviewerOut,
  errorText,
  loadErrorText,
  tourPlanApi,
} from "../api/tourPlanApi";
import {
  MONTHS,
  canPlanMonth,
  draftToEntries,
  entriesToDraft,
  incompleteDates,
  monthDates,
  shiftMonth,
  toggleId,
  weekdayShort,
} from "../utils/planDates";
import { ScreenSkeleton } from "../../../shared/components/Skeleton";
import { AppAlert } from "../../../shared/components/alert";
import { LOOKUP_STALE_MS, queryClient } from "../../../shared/query/queryClient";

const MY_AREAS_KEY = ["tourplan", "my-areas"] as const;
const REVIEWER_KEY = ["tourplan", "reviewer"] as const;

type DayType = "WORKING" | "ADMIN_WORK" | "HOLIDAY" | "LEAVE" | "MEETING";
const DAY_LABEL: Record<DayType, string> = {
  WORKING: "Working",
  ADMIN_WORK: "Admin work",
  HOLIDAY: "Holiday",
  LEAVE: "Leave",
  MEETING: "Meeting",
};
const NON_WORKING = { area_ids: [], area_request_ids: [], working_with_user_ids: [], area_id: null, area_request_id: null, working_with_user_id: null };

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  NOT_CREATED: { bg: colors.bluePastel, fg: colors.brandBlue, label: "Not created" },
  DRAFT: { bg: colors.bluePastel, fg: colors.brandBlue, label: "Draft" },
  SUBMITTED: { bg: colors.orangePastel, fg: colors.orange, label: "Pending approval" },
  APPROVED: { bg: colors.successGreenPastel, fg: colors.successGreen, label: "Approved" },
  REJECTED: { bg: colors.accentRedPastel, fg: colors.accentRed, label: "Rejected" },
  RETURNED: { bg: colors.orangePastel, fg: colors.orange, label: "Returned for correction" },
};

const areaLabel = (a: AreaRef) => `${a.name}${a.city ? `, ${a.city}` : ""}`;

export function MonthlyTourPlanScreen() {
  const navigation = useNavigation();
  const now = new Date();
  const [ym, setYm] = useState({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const [plan, setPlan] = useState<PlanOut | null>(null);
  const [areas, setAreas] = useState<AreaRef[]>([]);
  const [reviewer, setReviewer] = useState<ReviewerOut | null>(null);
  const [draft, setDraft] = useState<Record<string, EntryInput>>({});
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);

  // The plan is an editable document: always read fresh. My areas and my reviewer are lookups shared through the
  // query cache (reused for a few minutes, e.g. when moving between months; re-read after any submit, and on
  // pull-to-refresh / retry).
  const load = useCallback(async (fresh = false) => {
    try {
      setLoadError(null);
      const lookupStale = fresh ? 0 : LOOKUP_STALE_MS;
      const [p, a, r] = await Promise.all([
        tourPlanApi.myPlan(ym.year, ym.month),
        queryClient.fetchQuery({ queryKey: MY_AREAS_KEY, queryFn: tourPlanApi.myAreas, staleTime: lookupStale, retry: false }),
        queryClient.fetchQuery({ queryKey: REVIEWER_KEY, queryFn: tourPlanApi.reviewer, staleTime: lookupStale, retry: false }),
      ]);
      setPlan(p);
      setAreas(a.areas);
      setReviewer(r);
      setDraft(entriesToDraft(p.entries ?? []));
      setDirty(false);
    } catch (e) {
      setLoadError(loadErrorText(e, "Could not load your Tour Plan."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [ym.year, ym.month]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const editable = !!plan?.can_edit && canPlanMonth(ym.year, ym.month);
  const status = plan?.status ?? "NOT_CREATED";
  const st = STATUS_STYLE[status] ?? STATUS_STYLE.DRAFT;
  const missing = useMemo(() => incompleteDates(draft), [draft]);
  const planned = Object.keys(draft).length;
  const entryByDate = useMemo(() => new Map((plan?.entries ?? []).map((e) => [e.work_date, e])), [plan]);

  const setEntry = (date: string, patch: Partial<EntryInput>) => {
    setDraft((d) => ({
      ...d,
      [date]: { ...(d[date] ?? { day_type: "WORKING" }), ...patch, work_date: date } as EntryInput,
    }));
    setDirty(true);
  };
  const clearEntry = (date: string) => {
    setDraft((d) => {
      const n = { ...d };
      delete n[date];
      return n;
    });
    setDirty(true);
  };

  const save = async (): Promise<PlanOut | null> => {
    try {
      setBusy(true);
      const saved = await tourPlanApi.savePlan(ym.year, ym.month, draftToEntries(draft));
      setPlan(saved);
      setDraft(entriesToDraft(saved.entries ?? []));
      setDirty(false);
      return saved;
    } catch (e) {
      AppAlert.alert("Could not save", errorText(e, "Please try again."));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (missing.length) {
      AppAlert.alert("Complete the plan", `Choose an area for ${missing.length} working day(s) before submitting.`);
      return;
    }
    const saved = dirty ? await save() : plan;
    if (!saved) return;
    try {
      setBusy(true);
      setPlan(await tourPlanApi.submitPlan(ym.year, ym.month));
      AppAlert.alert("Submitted", reviewer?.manager ? `Sent to ${reviewer.manager.name} for approval.` : "Sent for approval.");
    } catch (e) {
      AppAlert.alert("Could not submit", errorText(e, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const decider = reviewer?.manager ? reviewer.manager.name : "Admin";

  /** Fill dates that are not planned yet with holidays, admin work days, approved leave and meetings from the server. */
  const prefill = async () => {
    try {
      setBusy(true);
      const out = await tourPlanApi.prefill(ym.year, ym.month);
      const free = out.days.filter((d) => !draft[d.work_date]);
      if (!free.length) {
        AppAlert.alert("Nothing to pre-fill", "Every holiday, admin work, leave and meeting date is already planned.");
        return;
      }
      setDraft((cur) => {
        const next = { ...cur };
        free.forEach((d) => {
          next[d.work_date] = { work_date: d.work_date, day_type: d.day_type, ...NON_WORKING, remarks: d.label ?? null } as EntryInput;
        });
        return next;
      });
      setDirty(true);
      AppAlert.alert("Pre-filled", `${free.length} date(s) filled. Review them and save the draft.`);
    } catch (e) {
      AppAlert.alert("Could not pre-fill", errorText(e, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const requestChange = (entryId: number, area: AreaRef, fromAreaId?: number | null) => {
    AppAlert.prompt(
      "Request area change",
      `Why do you need to work in ${area.name}? ${decider} decides this request.`,
      async (reason) => {
        if (!reason || reason.trim().length < 3) return;
        try {
          await tourPlanApi.requestChange(entryId, { to_area_id: area.id, from_area_id: fromAreaId ?? null, reason: reason.trim() });
          AppAlert.alert("Requested", `Your area-change request was sent to ${decider}.`);
          void load();
        } catch (e) {
          AppAlert.alert("Could not request", errorText(e, "Please try again."));
        }
      },
    );
  };

  const goMonth = (delta: number) => {
    if (dirty) {
      AppAlert.alert("Unsaved changes", "Save the draft before changing the month.");
      return;
    }
    setYm((cur) => shiftMonth(cur.year, cur.month, delta));
  };

  const dates = monthDates(ym.year, ym.month);
  const selected = editDate ? draft[editDate] : undefined;
  const selectedServer = editDate ? entryByDate.get(editDate) : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenHeader
        title="Monthly Tour Plan"
        subtitle={`${MONTHS[ym.month - 1]} ${ym.year}`}
        onBack={() => navigation.goBack()}
      />

      <View style={styles.monthRow}>
        <TouchableOpacity
          onPress={() => goMonth(-1)}
          style={styles.monthBtn}
          accessibilityLabel="Previous month"
        >
          <Feather name="chevron-left" size={20} color={colors.brandBlue} />
        </TouchableOpacity>
        <Text style={styles.monthText}>
          {MONTHS[ym.month - 1]} {ym.year}
        </Text>
        <TouchableOpacity onPress={() => goMonth(1)} style={styles.monthBtn} accessibilityLabel="Next month">
          <Feather name="chevron-right" size={20} color={colors.brandBlue} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ScreenSkeleton variant="cards" rows={4} label="Loading tour plan" />
      ) : loadError ? (
        <View style={styles.center}>
          <Text style={styles.error}>{loadError}</Text>
          <TouchableOpacity onPress={() => void load(true)} style={styles.retry}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={styles.body}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  void load(true);
                }}
              />
            }
          >
            <View style={[styles.banner, { backgroundColor: st.bg }]}>
              <Text style={[styles.bannerTitle, { color: st.fg }]}>{st.label}</Text>
              {(status === "REJECTED" || status === "RETURNED") && plan?.decision_remarks ? (
                <Text style={styles.bannerText}>Reason: {plan.decision_remarks}</Text>
              ) : null}
              {reviewer?.required && !reviewer.manager ? (
                <Text style={styles.bannerText}>{reviewer.message ?? "No Manager is assigned to you yet."}</Text>
              ) : reviewer?.manager ? (
                <Text style={styles.bannerText}>Approver: {reviewer.manager.name}</Text>
              ) : (
                <Text style={styles.bannerText}>Approver: Admin</Text>
              )}
              {plan?.submission_deadline ? (
                <Text style={styles.bannerText}>
                  {plan.cutoff_override
                    ? "Late submission allowed by Admin."
                    : `Submit by ${plan.submission_deadline}${plan.cutoff_passed ? " · deadline passed, ask your Admin to allow a late submission" : ""}`}
                </Text>
              ) : null}
              {plan && plan.pending_area_requests > 0 ? (
                <Text style={styles.bannerText}>
                  {plan.pending_area_requests} new-area request(s) waiting for Admin. Approval of this plan does not approve them.
                </Text>
              ) : null}
            </View>

            {editable ? (
              <TouchableOpacity style={styles.link} disabled={busy} onPress={() => void prefill()}>
                <Feather name="calendar" size={16} color={colors.brandBlue} />
                <Text style={styles.linkText}>Pre-fill holidays, admin work, leave and meetings</Text>
              </TouchableOpacity>
            ) : null}

            {areas.length === 0 && editable ? (
              <Text style={styles.hint}>
                No areas are assigned to you yet. Ask Admin to assign your areas, or request a new area for a date.
              </Text>
            ) : null}

            {dates.map((d) => {
              const e = draft[d];
              const server = entryByDate.get(d);
              // Show what is in the draft (not only what was last saved), so a fresh pick is visible immediately.
              const savedAreas = (server?.areas ?? []).map((a) => a.area).filter((a): a is AreaRef => !!a);
              const draftAreas = (e?.area_ids ?? [])
                .map((id) => areas.find((a) => a.id === id) ?? savedAreas.find((a) => a.id === id))
                .filter((a): a is AreaRef => !!a);
              const requested = (server?.areas ?? []).filter((a) => a.area_request_id && !a.area).map((a) => a.requested_area_name);
              const areaText = [...draftAreas.map(areaLabel), ...requested].filter(Boolean).join(" · ");
              const people = server?.working_with_people ?? [];
              return (
                <TouchableOpacity
                  key={d}
                  style={styles.row}
                  activeOpacity={0.8}
                  onPress={() => (editable || (status === "APPROVED" && server?.day_type === "WORKING")) && setEditDate(d)}
                >
                  <View style={styles.dateBox}>
                    <Text style={styles.dateNum}>{Number(d.slice(8))}</Text>
                    <Text style={styles.dateDay}>{weekdayShort(d)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    {e ? (
                      <>
                        <Text style={styles.rowTitle}>
                          {e.day_type === "WORKING" ? areaText || "Choose an area" : DAY_LABEL[e.day_type as DayType]}
                        </Text>
                        {server?.area_kind && server.area_kind !== "ASSIGNED" ? (
                          <Text style={styles.rowSub}>New area · {server.area_request_status?.toLowerCase()}</Text>
                        ) : null}
                        {people.length ? (
                          <Text style={styles.rowSub}>With {people.map((p) => p.name).join(", ")}</Text>
                        ) : null}
                        {server && server.deviations > 0 ? <Text style={styles.rowSub}>Route deviation on this day</Text> : null}
                        {server?.pending_change_request_id ? <Text style={styles.rowSub}>Area change requested</Text> : null}
                      </>
                    ) : (
                      <Text style={styles.rowEmpty}>{editable ? "Tap to plan" : "Not planned"}</Text>
                    )}
                  </View>
                  {e && e.day_type === "WORKING" && missing.includes(d) ? (
                    <Feather name="alert-circle" size={18} color={colors.accentRed} />
                  ) : (
                    <Feather name="chevron-right" size={18} color={colors.textFaint} />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {editable ? (
            <View style={styles.footer}>
              <Text style={styles.footerNote}>
                {planned} day(s) planned{missing.length ? ` · ${missing.length} need an area` : ""}
              </Text>
              <View style={styles.footerBtns}>
                <TouchableOpacity
                  style={[styles.btn, styles.btnGhost]}
                  disabled={busy || !dirty}
                  onPress={() => void save()}
                >
                  <Text style={[styles.btnText, { color: colors.brandBlue }]}>Save draft</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, (busy || reviewer?.required && !reviewer.manager) && styles.btnDisabled]}
                  disabled={busy || planned === 0 || (reviewer?.required && !reviewer.manager) === true}
                  onPress={() => void submit()}
                >
                  <Text style={styles.btnText}>{busy ? "Please wait…" : "Submit for approval"}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </>
      )}

      {/* Day editor */}
      <KeyboardSafeSheet
        visible={editDate !== null}
        title={editDate ? `${weekdayShort(editDate)}, ${editDate}` : ""}
        subtitle={editable ? "Plan this day" : "Approved plan"}
        onClose={() => setEditDate(null)}
        footer={
          editable ? (
            <TouchableOpacity style={styles.btn} onPress={() => setEditDate(null)}>
              <Text style={styles.btnText}>Done</Text>
            </TouchableOpacity>
          ) : undefined
        }
      >
        {editDate && editable ? (
          <View>
            <Text style={styles.label}>Day type</Text>
            <View style={styles.chips}>
              {(Object.keys(DAY_LABEL) as DayType[]).map((t) => (
                <TouchableOpacity
                  key={t}
                  style={[styles.chip, selected?.day_type === t && styles.chipOn]}
                  onPress={() =>
                    setEntry(editDate, {
                      day_type: t,
                      ...(t !== "WORKING" ? NON_WORKING : {}),
                    })
                  }
                >
                  <Text style={[styles.chipText, selected?.day_type === t && styles.chipTextOn]}>{DAY_LABEL[t]}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {selected?.day_type === "WORKING" ? (
              <>
                <Text style={styles.label}>Working areas (up to 5)</Text>
                <View style={styles.chips}>
                  {areas.map((a) => {
                    const on = (selected.area_ids ?? []).includes(a.id);
                    return (
                      <TouchableOpacity
                        key={a.id}
                        style={[styles.chip, on && styles.chipOn]}
                        onPress={() => setEntry(editDate, { area_ids: toggleId(selected.area_ids, a.id), area_id: null })}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{areaLabel(a)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                {(selected.area_request_ids?.length ?? 0) > 0 ? (
                  <Text style={styles.hint}>
                    A new-area request is attached to this day. Admin decides it; this plan is not approval for the area.
                  </Text>
                ) : null}
                <TouchableOpacity
                  style={styles.link}
                  onPress={() => {
                    setRequestOpen(true);
                  }}
                >
                  <Feather name="plus-circle" size={16} color={colors.brandBlue} />
                  <Text style={styles.linkText}>My area is not listed — request a new area</Text>
                </TouchableOpacity>

                {(plan?.working_with_options ?? []).length ? (
                  <>
                    <Text style={styles.label}>Working with</Text>
                    <View style={styles.chips}>
                      <TouchableOpacity
                        style={[styles.chip, !(selected.working_with_user_ids?.length) && styles.chipOn]}
                        onPress={() => setEntry(editDate, { working_with_user_ids: [], working_with_user_id: null })}
                      >
                        <Text style={[styles.chipText, !(selected.working_with_user_ids?.length) && styles.chipTextOn]}>Alone</Text>
                      </TouchableOpacity>
                      {(plan?.working_with_options ?? []).map((p) => {
                        const on = (selected.working_with_user_ids ?? []).includes(p.id);
                        return (
                          <TouchableOpacity
                            key={p.id}
                            style={[styles.chip, on && styles.chipOn]}
                            onPress={() =>
                              setEntry(editDate, {
                                working_with_user_ids: toggleId(selected.working_with_user_ids, p.id),
                                working_with_user_id: null,
                              })
                            }
                          >
                            <Text style={[styles.chipText, on && styles.chipTextOn]}>{p.name}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                ) : null}
              </>
            ) : null}

            <Text style={styles.label}>Remarks (optional)</Text>
            <TextInput
              style={styles.input}
              value={selected?.remarks ?? ""}
              maxLength={255}
              onChangeText={(t) => setEntry(editDate, { remarks: t || null })}
              placeholder="Note for your approver"
              placeholderTextColor={colors.textFaint}
            />
            {selected ? (
              <TouchableOpacity style={styles.link} onPress={() => (clearEntry(editDate), setEditDate(null))}>
                <Feather name="trash-2" size={16} color={colors.accentRed} />
                <Text style={[styles.linkText, { color: colors.accentRed }]}>Clear this day</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : editDate && selectedServer?.day_type === "WORKING" && status === "APPROVED" ? (
          <View>
            <Text style={styles.hint}>
              This plan is approved. To work in a different assigned area on this day, ask {decider} for a change.
            </Text>
            <View style={styles.chips}>
              {areas
                .filter((a) => !(selectedServer.areas ?? []).some((x) => x.area?.id === a.id) && a.id !== selectedServer.area?.id)
                .map((a) => (
                  <TouchableOpacity
                    key={a.id}
                    style={styles.chip}
                    onPress={() => requestChange(selectedServer.id, a, selectedServer.area?.id ?? null)}
                  >
                    <Text style={styles.chipText}>{areaLabel(a)}</Text>
                  </TouchableOpacity>
                ))}
            </View>
          </View>
        ) : null}
      </KeyboardSafeSheet>

      <NewAreaRequestSheet
        visible={requestOpen}
        date={editDate}
        onClose={() => setRequestOpen(false)}
        onCreate={async (payload) => {
          if (!editDate) return;
          // The request belongs to a saved plan, so persist the draft first. Working days that still have no
          // area (including this one, whose area is the request itself) cannot be saved yet, so leave them out.
          const incomplete = new Set(incompleteDates(draft));
          const complete = Object.fromEntries(Object.entries(draft).filter(([d]) => !incomplete.has(d)));
          try {
            setBusy(true);
            await tourPlanApi.savePlan(ym.year, ym.month, draftToEntries(complete));
            const req = await tourPlanApi.requestArea({
              year: ym.year,
              month: ym.month,
              planned_date: editDate,
              ...payload,
            });
            // Link the request to this day and save again, so it survives a reload.
            const saved = await tourPlanApi.savePlan(
              ym.year,
              ym.month,
              draftToEntries({
                ...complete,
                [editDate]: {
                  ...(draft[editDate] ?? {}),
                  work_date: editDate,
                  day_type: "WORKING",
                  area_id: null,
                  area_request_id: null,
                  area_request_ids: [...(draft[editDate]?.area_request_ids ?? []), req.id],
                } as EntryInput,
              }),
            );
            setPlan(saved);
            setDraft(entriesToDraft(saved.entries ?? []));
            setDirty(false);
            setRequestOpen(false);
            setEditDate(null);
            AppAlert.alert("Request sent", "Admin will decide the new area. It is not assigned to you automatically.");
          } catch (e) {
            AppAlert.alert("Could not send request", errorText(e, "Please try again."));
          } finally {
            setBusy(false);
          }
        }}
      />
    </SafeAreaView>
  );
}

interface NewAreaProps {
  visible: boolean;
  date: string | null;
  onClose: () => void;
  onCreate: (p: { state_id: number; city_id?: number; requested_area_name: string; reason: string }) => Promise<void>;
}

function NewAreaRequestSheet({ visible, date, onClose, onCreate }: NewAreaProps) {
  const [states, setStates] = useState<StateDto[]>([]);
  const [cities, setCities] = useState<CityDto[]>([]);
  const [stateId, setStateId] = useState<number | null>(null);
  const [cityId, setCityId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (visible && states.length === 0) void mastersApi.getStates().then(setStates).catch(() => undefined);
  }, [visible, states.length]);
  useEffect(() => {
    setCityId(null);
    setCities([]);
    if (stateId) void mastersApi.getCities(stateId).then(setCities).catch(() => undefined);
  }, [stateId]);

  const valid = !!stateId && name.trim().length > 1 && reason.trim().length >= 3;

  return (
    <KeyboardSafeSheet
      visible={visible}
      title="Request a new area"
      subtitle={date ?? undefined}
      onClose={onClose}
      footer={
        <TouchableOpacity
          style={[styles.btn, (!valid || sending) && styles.btnDisabled]}
          disabled={!valid || sending}
          onPress={async () => {
            setSending(true);
            await onCreate({
              state_id: stateId as number,
              city_id: cityId ?? undefined,
              requested_area_name: name.trim(),
              reason: reason.trim(),
            });
            setSending(false);
          }}
        >
          <Text style={styles.btnText}>{sending ? "Sending…" : "Send to Admin"}</Text>
        </TouchableOpacity>
      }
    >
      <Text style={styles.hint}>Admin decides this request. It does not assign the area to you automatically.</Text>
      <Text style={styles.label}>State</Text>
      <View style={styles.chips}>
        {states.map((s) => (
          <TouchableOpacity key={s.id} style={[styles.chip, stateId === s.id && styles.chipOn]} onPress={() => setStateId(s.id)}>
            <Text style={[styles.chipText, stateId === s.id && styles.chipTextOn]}>{s.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {cities.length > 0 ? (
        <>
          <Text style={styles.label}>City (optional)</Text>
          <View style={styles.chips}>
            {cities.map((c) => (
              <TouchableOpacity key={c.id} style={[styles.chip, cityId === c.id && styles.chipOn]} onPress={() => setCityId(c.id)}>
                <Text style={[styles.chipText, cityId === c.id && styles.chipTextOn]}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}
      <Text style={styles.label}>Area name</Text>
      <TextInput style={styles.input} value={name} onChangeText={setName} maxLength={100} placeholder="Area name" placeholderTextColor={colors.textFaint} />
      <Text style={styles.label}>Reason</Text>
      <TextInput
        style={[styles.input, { minHeight: 70, textAlignVertical: "top" }]}
        value={reason}
        onChangeText={setReason}
        multiline
        maxLength={500}
        placeholder="Why do you need this area?"
        placeholderTextColor={colors.textFaint}
      />
    </KeyboardSafeSheet>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  monthBtn: { padding: spacing.sm, borderRadius: radii.full, backgroundColor: colors.bluePastel },
  monthText: { fontSize: 16, fontWeight: "700", color: colors.textInk },
  body: { padding: spacing.lg, paddingBottom: 140, gap: spacing.sm },
  center: { alignItems: "center", marginTop: spacing.xxl, gap: spacing.md },
  error: { color: colors.accentRed, textAlign: "center", paddingHorizontal: spacing.lg },
  retry: { paddingHorizontal: spacing.xl, paddingVertical: spacing.sm, borderRadius: radii.full, backgroundColor: colors.brandBlue },
  retryText: { color: colors.textLight, fontWeight: "700" },
  banner: { borderRadius: radii.lg, padding: spacing.md, gap: 2, marginBottom: spacing.sm },
  bannerTitle: { fontWeight: "800", fontSize: 14 },
  bannerText: { color: colors.textMuted, fontSize: 12 },
  hint: { color: colors.textMuted, fontSize: 12, marginVertical: spacing.sm },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.md, ...shadows.soft },
  dateBox: { width: 44, alignItems: "center" },
  dateNum: { fontSize: 18, fontWeight: "800", color: colors.textInk },
  dateDay: { fontSize: 11, color: colors.textFaint },
  rowTitle: { fontSize: 14, fontWeight: "700", color: colors.textInk },
  rowSub: { fontSize: 11, color: colors.textMuted },
  rowEmpty: { fontSize: 13, color: colors.textFaint },
  footer: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: colors.surface, padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border, gap: spacing.sm },
  footerNote: { fontSize: 12, color: colors.textMuted },
  footerBtns: { flexDirection: "row", gap: spacing.sm },
  btn: { flex: 1, alignItems: "center", paddingVertical: spacing.md, borderRadius: radii.full, backgroundColor: colors.brandBlue },
  btnGhost: { backgroundColor: colors.bluePastel },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: colors.textLight, fontWeight: "700" },
  label: { fontSize: 12, fontWeight: "700", color: colors.textMuted, marginTop: spacing.md, marginBottom: spacing.xs },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.full, backgroundColor: colors.inputBackground, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  chipText: { fontSize: 13, color: colors.textInk },
  chipTextOn: { color: colors.textLight, fontWeight: "700" },
  input: { backgroundColor: colors.inputBackground, borderRadius: radii.md, padding: spacing.md, color: colors.textInk, borderWidth: 1, borderColor: colors.border },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md },
  linkText: { color: colors.brandBlue, fontWeight: "600", fontSize: 13 },
});
