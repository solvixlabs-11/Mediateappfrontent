import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { AssignableEmployeeDto, tasksApi } from "../api/tasksApi";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { colors, radii, spacing, typography, shadows } from "../../../theme";
import { AppAlert } from "../../../shared/components/alert";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import { getTodayDateIST } from "../../../shared/utils/date";
import { formatDateInput, parseIsoDate } from "../../tours/utils/dates";
import { PRIORITIES, formatTimeInput, parseTimeInput } from "../utils/taskUi";

interface TaskFormModalProps {
  visible: boolean;
  isAdmin: boolean;
  onClose: () => void;
  onTaskCreated: () => void;
}

const newUuid = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Assign a task (Admin: any active employee; Manager: own MRs). One copy per selected person. */
export const TaskFormModal: React.FC<TaskFormModalProps> = ({ visible, isAdmin, onClose, onTaskCreated }) => {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState(getTodayDateIST());
  const [dueTime, setDueTime] = useState("");
  const [priority, setPriority] = useState<string>("MEDIUM");
  const [people, setPeople] = useState<AssignableEmployeeDto[]>([]);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // one key per form: a retry after a dropped connection returns the same task instead of a duplicate
  const [clientUuid, setClientUuid] = useState(newUuid);

  useEffect(() => {
    if (!visible) return;
    setLoadingPeople(true);
    setPeopleError(null);
    tasksApi
      .assignable()
      .then(setPeople)
      .catch((err) => setPeopleError(getApiErrorMessage(err, "Could not load employees.")))
      .finally(() => setLoadingPeople(false));
  }, [visible]);

  const roles = useMemo(() => [...new Set(people.map((p) => p.role))].sort(), [people]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter(
      (p) =>
        (!roleFilter || p.role === roleFilter) &&
        (!q || [p.full_name, p.employee_code, p.manager_name].some((v) => (v || "").toLowerCase().includes(q))),
    );
  }, [people, search, roleFilter]);

  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allShownSelected = shown.length > 0 && shown.every((p) => selected.includes(p.id));
  const toggleAllShown = () =>
    setSelected((s) =>
      allShownSelected ? s.filter((id) => !shown.some((p) => p.id === id)) : [...new Set([...s, ...shown.map((p) => p.id)])],
    );

  const reset = () => {
    setTitle("");
    setDescription("");
    setInstructions("");
    setStartDate("");
    setDueDate(getTodayDateIST());
    setDueTime("");
    setPriority("MEDIUM");
    setSelected([]);
    setSearch("");
    setRoleFilter(null);
    setClientUuid(newUuid());
  };

  const handleSubmit = async () => {
    if (title.trim().length < 2) return AppAlert.alert("Required", "Please enter a task title.");
    if (!parseIsoDate(dueDate)) return AppAlert.alert("Check the due date", "Enter the due date as YYYY-MM-DD.");
    if (dueDate < getTodayDateIST()) return AppAlert.alert("Check the due date", "The due date cannot be in the past.");
    if (startDate && !parseIsoDate(startDate)) return AppAlert.alert("Check the start date", "Enter the start date as YYYY-MM-DD.");
    if (startDate && startDate > dueDate) return AppAlert.alert("Check the dates", "The start date cannot be after the due date.");
    const time = parseTimeInput(dueTime);
    if (time === undefined) return AppAlert.alert("Check the due time", "Enter the time as HH:MM (24-hour), e.g. 17:30.");
    if (!selected.length) return AppAlert.alert("Required", "Choose at least one employee.");
    setSubmitting(true);
    try {
      const res = await tasksApi.create({
        title: title.trim(),
        description: description.trim() || null,
        instructions: instructions.trim() || null,
        priority,
        start_date: startDate || null,
        due_date: dueDate,
        due_time: time,
        assignee_ids: selected,
        client_uuid: clientUuid,
      });
      AppAlert.alert("Task assigned", `Assigned to ${res.created_count} employee(s).`);
      reset();
      onTaskCreated();
    } catch (err) {
      AppAlert.alert("Could not assign", getApiErrorMessage(err, "Please check the details and try again."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <StatusBar style="light" />
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScreenHeader
            title="Assign Task"
            subtitle={isAdmin ? "Assign to any active employee" : "Assign to your MRs"}
            variant="navy"
            onBack={onClose}
          />

          <ScrollView contentContainerStyle={styles.formContent} keyboardShouldPersistTaps="handled">
            <View style={styles.sectionCard}>
              <Text style={styles.label}>
                Title <Text style={styles.required}>*</Text>
              </Text>
              <TextInput style={styles.input} placeholder="What needs to be done" placeholderTextColor={colors.textFaint} value={title} onChangeText={setTitle} maxLength={200} />

              <Text style={styles.label}>Description</Text>
              <TextInput style={[styles.input, styles.textArea]} placeholderTextColor={colors.textFaint} value={description} onChangeText={setDescription} multiline maxLength={4000} />

              <Text style={styles.label}>Priority</Text>
              <View style={styles.chipsRow}>
                {PRIORITIES.map((p) => (
                  <TouchableOpacity key={p} style={[styles.chipBtn, priority === p && styles.chipSelected]} onPress={() => setPriority(p)}>
                    <Text style={[styles.chipText, priority === p && styles.chipTextSelected]}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.row}>
                <View style={styles.half}>
                  <Text style={styles.label}>Start date</Text>
                  <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textFaint} keyboardType="number-pad" value={startDate} onChangeText={(v) => setStartDate(formatDateInput(v))} />
                </View>
                <View style={styles.half}>
                  <Text style={styles.label}>
                    Due date <Text style={styles.required}>*</Text>
                  </Text>
                  <TextInput style={styles.input} placeholder="YYYY-MM-DD" placeholderTextColor={colors.textFaint} keyboardType="number-pad" value={dueDate} onChangeText={(v) => setDueDate(formatDateInput(v))} />
                </View>
              </View>
              <Text style={styles.label}>Due time (optional, 24-hour)</Text>
              <TextInput style={styles.input} placeholder="HH:MM e.g. 17:30" placeholderTextColor={colors.textFaint} keyboardType="number-pad" value={dueTime} onChangeText={(v) => setDueTime(formatTimeInput(v))} />

              <Text style={styles.label}>Instructions / remarks</Text>
              <TextInput style={[styles.input, styles.textArea]} placeholderTextColor={colors.textFaint} value={instructions} onChangeText={setInstructions} multiline maxLength={4000} />
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.assignHeader}>
                <Text style={styles.cardTitle}>Assign to ({selected.length} selected)</Text>
                {shown.length ? (
                  <TouchableOpacity onPress={toggleAllShown}>
                    <Text style={styles.linkText}>{allShownSelected ? "Clear shown" : "Select all shown"}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              <TextInput style={styles.input} placeholder="Search name, code or manager" placeholderTextColor={colors.textFaint} value={search} onChangeText={setSearch} />
              {isAdmin && roles.length > 1 ? (
                <View style={[styles.chipsRow, { marginTop: spacing.sm }]}>
                  <TouchableOpacity style={[styles.chipBtn, !roleFilter && styles.chipSelected]} onPress={() => setRoleFilter(null)}>
                    <Text style={[styles.chipText, !roleFilter && styles.chipTextSelected]}>All</Text>
                  </TouchableOpacity>
                  {roles.map((r) => (
                    <TouchableOpacity key={r} style={[styles.chipBtn, roleFilter === r && styles.chipSelected]} onPress={() => setRoleFilter(r)}>
                      <Text style={[styles.chipText, roleFilter === r && styles.chipTextSelected]}>{r}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
              {loadingPeople ? (
                <ActivityIndicator style={{ marginTop: spacing.md }} color={colors.navy} />
              ) : peopleError ? (
                <Text style={styles.emptyText}>{peopleError}</Text>
              ) : !shown.length ? (
                <Text style={styles.emptyText}>{people.length ? "No one matches the search." : "There is no one you can assign tasks to."}</Text>
              ) : (
                shown.map((p) => {
                  const on = selected.includes(p.id);
                  return (
                    <TouchableOpacity key={p.id} style={styles.personRow} onPress={() => toggle(p.id)} accessibilityLabel={`Select ${p.full_name}`}>
                      <Feather name={on ? "check-square" : "square"} size={20} color={on ? colors.brandBlue : colors.textFaint} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.personName}>{p.full_name}</Text>
                        <Text style={styles.personMeta}>
                          {[p.employee_code, p.role, p.manager_name ? `Mgr: ${p.manager_name}` : null].filter(Boolean).join(" · ")}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>

            <TouchableOpacity style={[styles.submitBtn, submitting && styles.submitBtnDisabled]} onPress={() => void handleSubmit()} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <>
                  <Feather name="send" size={18} color={colors.surface} />
                  <Text style={styles.submitBtnText}>Assign Task</Text>
                </>
              )}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  formContent: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.lg },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  cardTitle: { ...typography.heading, fontSize: 15, fontWeight: "800", color: colors.textInk },
  assignHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  linkText: { fontSize: 12, fontWeight: "700", color: colors.brandBlue },
  label: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.navy,
    marginBottom: 6,
    marginTop: spacing.md,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  required: { color: colors.accentRed },
  input: {
    backgroundColor: colors.inputBackground,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
    fontSize: 14,
    color: colors.textInk,
  },
  textArea: { minHeight: 72, textAlignVertical: "top" },
  row: { flexDirection: "row", gap: spacing.md },
  half: { flex: 1 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 2 },
  chipBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.inputBackground,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  chipSelected: { backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  chipText: { ...typography.caption, fontSize: 12, fontWeight: "700", color: colors.textMuted },
  chipTextSelected: { color: colors.surface, fontWeight: "800" },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  personName: { fontSize: 14, fontWeight: "700", color: colors.textInk },
  personMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  emptyText: { ...typography.body, fontSize: 13, color: colors.textMuted, marginTop: spacing.md, textAlign: "center" },
  submitBtn: {
    flexDirection: "row",
    backgroundColor: colors.navy,
    borderRadius: radii.lg,
    paddingVertical: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    ...shadows.soft,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { ...typography.button, color: colors.surface, fontSize: 15, fontWeight: "800" },
});
