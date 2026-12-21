import React, { useCallback, useEffect, useState } from "react";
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
import { TaskDto, tasksApi } from "../api/tasksApi";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { colors, radii, spacing, typography, shadows } from "../../../theme";
import { formatDateTimeIST } from "../../../shared/utils/date";
import { prettyDate } from "../../tours/utils/dates";
import { AppAlert } from "../../../shared/components/alert";
import { getApiErrorMessage } from "../../../shared/utils/apiError";
import { HISTORY_LABEL, formatTime12, statusLabel } from "../utils/taskUi";

interface TaskDetailModalProps {
  visible: boolean;
  /** The task to show; it is re-read from the server on open (history, allowed actions). */
  taskId: number | null;
  onClose: () => void;
  onTaskUpdated: (updatedTask: TaskDto) => void;
}

type Dialog = "progress" | "submit" | "reject" | "cancel" | "reopen" | null;
const DIALOG: Record<Exclude<Dialog, null>, { title: string; hint: string; button: string; min: number }> = {
  progress: { title: "Progress update", hint: "What have you done so far?", button: "Save update", min: 1 },
  submit: { title: "Submit as done", hint: "Describe what you completed (required)", button: "Submit for review", min: 2 },
  reject: { title: "Send back", hint: "Why is it not complete? (required, the employee sees this)", button: "Send back", min: 3 },
  cancel: { title: "Cancel task", hint: "Reason for cancelling (required)", button: "Cancel task", min: 3 },
  reopen: { title: "Reopen task", hint: "Reason for reopening (required)", button: "Reopen", min: 3 },
};

const STATUS_TONE: Record<string, { bg: string; fg: string }> = {
  ASSIGNED: { bg: colors.bluePastel, fg: colors.brandBlue },
  IN_PROGRESS: { bg: colors.warningPastel, fg: colors.warning },
  SUBMITTED: { bg: colors.orangePastel, fg: colors.orange },
  COMPLETED: { bg: colors.successGreenPastel, fg: colors.successGreen },
  REOPENED: { bg: colors.dangerPastel, fg: colors.accentRed },
  CANCELLED: { bg: colors.border, fg: colors.textMuted },
};

export const TaskDetailModal: React.FC<TaskDetailModalProps> = ({ visible, taskId, onClose, onTaskUpdated }) => {
  const [task, setTask] = useState<TaskDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState("");
  const [percent, setPercent] = useState("");
  const [commentInput, setCommentInput] = useState("");

  const load = useCallback(async () => {
    if (taskId === null) return;
    setLoadError(null);
    try {
      setTask(await tasksApi.getById(taskId));
    } catch (err) {
      setLoadError(getApiErrorMessage(err, "Could not load this task."));
    }
  }, [taskId]);

  useEffect(() => {
    if (visible) {
      setTask(null);
      void load();
    }
  }, [visible, load]);

  const apply = async (fn: () => Promise<TaskDto>, done: string) => {
    setBusy(true);
    try {
      const updated = await fn();
      setTask(updated);
      onTaskUpdated(updated);
      setDialog(null);
      setText("");
      setPercent("");
      AppAlert.alert("Saved", done);
    } catch (err) {
      AppAlert.alert("Could not save", getApiErrorMessage(err, "Please try again."));
      void load(); // someone else may have changed it: show the current state
    } finally {
      setBusy(false);
    }
  };

  const confirmDialog = () => {
    if (!task || !dialog) return;
    const note = text.trim();
    if (dialog === "progress") {
      const p = percent.trim() ? Number(percent) : null;
      if (p !== null && (Number.isNaN(p) || p < 0 || p > 100)) {
        AppAlert.alert("Check progress", "Progress must be a number from 0 to 100.");
        return;
      }
      void apply(() => tasksApi.progress(task.id, note, p), "Progress saved.");
    } else if (dialog === "submit") {
      void apply(() => tasksApi.submit(task.id, note), "Submitted. The person who assigned it will review it.");
    } else if (dialog === "reject") {
      void apply(() => tasksApi.review(task.id, "REJECTED", note), "Task sent back to the employee.");
    } else if (dialog === "cancel") {
      void apply(() => tasksApi.cancel(task.id, note), "Task cancelled.");
    } else {
      void apply(() => tasksApi.reopen(task.id, note), "Task reopened.");
    }
  };

  const sendComment = async () => {
    if (!task || !commentInput.trim()) return;
    setBusy(true);
    try {
      await tasksApi.addComment(task.id, { message: commentInput.trim() });
      setCommentInput("");
      await load();
    } catch (err) {
      AppAlert.alert("Could not send", getApiErrorMessage(err, "Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const can = (a: string) => task?.allowed_actions?.includes(a) ?? false;
  const tone = task ? STATUS_TONE[task.status] ?? STATUS_TONE.CANCELLED : STATUS_TONE.CANCELLED;
  const actionButtons: { key: string; label: string; icon: keyof typeof Feather.glyphMap; color: string; onPress: () => void }[] = task
    ? [
        ...(can("start") ? [{ key: "start", label: "Start", icon: "play" as const, color: colors.brandBlue, onPress: () => void apply(() => tasksApi.start(task.id), "Task started.") }] : []),
        ...(can("progress") ? [{ key: "progress", label: "Update progress", icon: "trending-up" as const, color: colors.navy, onPress: () => setDialog("progress") }] : []),
        ...(can("submit") ? [{ key: "submit", label: "Submit as done", icon: "send" as const, color: colors.successGreen, onPress: () => setDialog("submit") }] : []),
        ...(can("approve") ? [{ key: "approve", label: "Approve", icon: "check-circle" as const, color: colors.successGreen, onPress: () => void apply(() => tasksApi.review(task.id, "APPROVED"), "Task approved as completed.") }] : []),
        ...(can("reject") ? [{ key: "reject", label: "Send back", icon: "corner-up-left" as const, color: colors.accentRed, onPress: () => setDialog("reject") }] : []),
        ...(can("cancel") ? [{ key: "cancel", label: "Cancel task", icon: "x-circle" as const, color: colors.textMuted, onPress: () => setDialog("cancel") }] : []),
        ...(can("reopen") ? [{ key: "reopen", label: "Reopen", icon: "rotate-ccw" as const, color: colors.brandBlue, onPress: () => setDialog("reopen") }] : []),
      ]
    : [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
        <StatusBar style="light" />
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScreenHeader title="Task Details" subtitle={task ? `#${task.id}` : "Loading"} variant="navy" onBack={onClose} />

          {!task ? (
            <View style={styles.center}>
              {loadError ? (
                <>
                  <Text style={styles.errorText}>{loadError}</Text>
                  <TouchableOpacity onPress={() => void load()} style={styles.retryBtn}>
                    <Text style={styles.retryText}>Try again</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <ActivityIndicator color={colors.navy} />
              )}
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.content}>
              <View style={styles.detailCard}>
                <View style={styles.statusRow}>
                  <View style={[styles.pill, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.pillText, { color: tone.fg }]}>{statusLabel(task.status)}</Text>
                  </View>
                  {task.is_overdue ? (
                    <View style={[styles.pill, { backgroundColor: colors.dangerPastel }]}>
                      <Text style={[styles.pillText, { color: colors.accentRed }]}>Overdue</Text>
                    </View>
                  ) : null}
                  <View style={[styles.pill, { backgroundColor: colors.bluePastel }]}>
                    <Text style={[styles.pillText, { color: colors.brandBlue }]}>{task.priority} PRIORITY</Text>
                  </View>
                </View>

                <Text style={styles.titleText}>{task.title}</Text>
                {task.description ? <Text style={styles.descText}>{task.description}</Text> : null}
                {task.instructions ? (
                  <View style={styles.noteBox}>
                    <Text style={styles.infoLabel}>INSTRUCTIONS</Text>
                    <Text style={styles.noteText}>{task.instructions}</Text>
                  </View>
                ) : null}

                <View style={styles.infoGrid}>
                  <Info label="DUE" icon="calendar" value={`${prettyDate(task.due_date)}${task.due_time ? `, ${formatTime12(task.due_time)}` : ""}`} danger={task.is_overdue} />
                  {task.start_date ? <Info label="START" icon="play" value={prettyDate(task.start_date)} /> : null}
                  <Info label="ASSIGNED TO" icon="user" value={task.assigned_to_name ?? "—"} />
                  <Info label="ASSIGNED BY" icon="user-check" value={task.created_by_name ?? "—"} />
                  {task.progress_percent != null ? <Info label="PROGRESS" icon="trending-up" value={`${task.progress_percent}%`} /> : null}
                </View>
                {task.completion_note ? (
                  <View style={styles.noteBox}>
                    <Text style={styles.infoLabel}>COMPLETION NOTE</Text>
                    <Text style={styles.noteText}>{task.completion_note}</Text>
                  </View>
                ) : null}
                {task.status === "CANCELLED" && task.cancel_reason ? (
                  <View style={styles.noteBox}>
                    <Text style={styles.infoLabel}>CANCEL REASON</Text>
                    <Text style={styles.noteText}>{task.cancel_reason}</Text>
                  </View>
                ) : null}

                {actionButtons.length ? (
                  <View style={styles.actionsRow}>
                    {actionButtons.map((b) => (
                      <TouchableOpacity
                        key={b.key}
                        style={[styles.actionBtn, { backgroundColor: b.color }]}
                        onPress={b.onPress}
                        disabled={busy}
                        activeOpacity={0.85}
                        accessibilityLabel={b.label}
                      >
                        <Feather name={b.icon} size={14} color={colors.surface} />
                        <Text style={styles.actionText}>{b.label}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </View>

              <View style={styles.detailCard}>
                <Text style={styles.sectionTitle}>History</Text>
                {(task.history ?? []).map((h, i) => (
                  <View key={h.id} style={styles.historyRow}>
                    <View style={styles.historyRail}>
                      <View style={styles.historyDot} />
                      {i < (task.history ?? []).length - 1 ? <View style={styles.historyLine} /> : null}
                    </View>
                    <View style={styles.historyBody}>
                      <Text style={styles.historyAction}>
                        {HISTORY_LABEL[h.action] ?? h.action}
                        {h.progress_percent != null ? ` · ${h.progress_percent}%` : ""}
                      </Text>
                      <Text style={styles.historyMeta}>
                        {h.actor_name ?? "System"} · {formatDateTimeIST(h.created_at)}
                      </Text>
                      {h.note ? <Text style={styles.historyNote}>{h.note}</Text> : null}
                    </View>
                  </View>
                ))}
              </View>

              <View style={styles.detailCard}>
                <Text style={styles.sectionTitle}>Comments ({task.comments_count || 0})</Text>
                {(task.comments ?? []).map((c) => (
                  <View key={c.id} style={styles.commentItem}>
                    <Text style={styles.commentAuthor}>
                      {c.user_name || "—"} <Text style={styles.historyMeta}>· {formatDateTimeIST(c.created_at)}</Text>
                    </Text>
                    <Text style={styles.noteText}>{c.message}</Text>
                  </View>
                ))}
                {can("comment") ? (
                  <View style={styles.inputBar}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="Write a comment..."
                      placeholderTextColor={colors.textFaint}
                      value={commentInput}
                      onChangeText={setCommentInput}
                      multiline
                      maxLength={2000}
                    />
                    <TouchableOpacity
                      style={[styles.sendBtn, !commentInput.trim() && styles.sendBtnDisabled]}
                      onPress={() => void sendComment()}
                      disabled={!commentInput.trim() || busy}
                      accessibilityLabel="Send comment"
                    >
                      <Feather name="send" size={16} color={colors.surface} />
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            </ScrollView>
          )}

          <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={() => setDialog(null)}>
            <View style={styles.backdrop}>
              <View style={styles.dialog}>
                {dialog ? (
                  <>
                    <Text style={styles.sectionTitle}>{DIALOG[dialog].title}</Text>
                    <TextInput
                      style={[styles.textInput, styles.dialogInput]}
                      placeholder={DIALOG[dialog].hint}
                      placeholderTextColor={colors.textFaint}
                      value={text}
                      onChangeText={setText}
                      multiline
                      maxLength={2000}
                      autoFocus
                    />
                    {dialog === "progress" ? (
                      <TextInput
                        style={[styles.textInput, { marginTop: spacing.sm }]}
                        placeholder="Progress % (optional, 0-100)"
                        placeholderTextColor={colors.textFaint}
                        keyboardType="number-pad"
                        value={percent}
                        onChangeText={(v) => setPercent(v.replace(/\D/g, "").slice(0, 3))}
                      />
                    ) : null}
                    <View style={styles.dialogButtons}>
                      <TouchableOpacity onPress={() => setDialog(null)} style={styles.dialogCancel}>
                        <Text style={styles.retryText}>Close</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={confirmDialog}
                        disabled={busy || text.trim().length < DIALOG[dialog].min}
                        style={[styles.dialogOk, (busy || text.trim().length < DIALOG[dialog].min) && styles.sendBtnDisabled]}
                      >
                        {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.actionText}>{DIALOG[dialog].button}</Text>}
                      </TouchableOpacity>
                    </View>
                  </>
                ) : null}
              </View>
            </View>
          </Modal>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const Info: React.FC<{ label: string; icon: keyof typeof Feather.glyphMap; value: string; danger?: boolean }> = ({ label, icon, value, danger }) => (
  <View style={styles.infoCol}>
    <Text style={styles.infoLabel}>{label}</Text>
    <View style={styles.infoRow}>
      <Feather name={icon} size={14} color={danger ? colors.accentRed : colors.textMuted} />
      <Text style={[styles.infoVal, danger && { color: colors.accentRed }]}>{value}</Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  errorText: { ...typography.body, color: colors.textMuted, textAlign: "center" },
  retryBtn: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radii.full, backgroundColor: colors.bluePastel },
  retryText: { fontSize: 13, fontWeight: "700", color: colors.navy },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  detailCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  statusRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm, marginBottom: spacing.md },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radii.full },
  pillText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.4 },
  titleText: { ...typography.heading, fontSize: 18, fontWeight: "800", color: colors.textInk, marginBottom: spacing.xs },
  descText: { ...typography.body, fontSize: 14, color: colors.textMuted, lineHeight: 20, marginBottom: spacing.sm },
  noteBox: { backgroundColor: colors.inputBackground, borderRadius: radii.lg, padding: spacing.md, marginTop: spacing.sm },
  noteText: { ...typography.body, fontSize: 13, color: colors.textInk, lineHeight: 19 },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg, marginTop: spacing.sm },
  infoCol: { minWidth: 120 },
  infoLabel: { ...typography.caption, fontSize: 10, fontWeight: "700", color: colors.textFaint, marginBottom: 4, letterSpacing: 0.5 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  infoVal: { ...typography.body, fontSize: 13, fontWeight: "700", color: colors.textInk },
  actionsRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.lg },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radii.full },
  actionText: { color: colors.surface, fontSize: 13, fontWeight: "800" },
  sectionTitle: { ...typography.heading, fontSize: 15, fontWeight: "800", color: colors.textInk, marginBottom: spacing.md },
  historyRow: { flexDirection: "row", gap: spacing.sm },
  historyRail: { width: 14, alignItems: "center" },
  historyDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brandBlue, marginTop: 4 },
  historyLine: { flex: 1, width: 2, backgroundColor: colors.borderLight, marginVertical: 2 },
  historyBody: { flex: 1, paddingBottom: spacing.md },
  historyAction: { fontSize: 13, fontWeight: "800", color: colors.textInk },
  historyMeta: { fontSize: 11, color: colors.textFaint, fontWeight: "400" },
  historyNote: { fontSize: 13, color: colors.textInk, marginTop: 3, lineHeight: 18 },
  commentItem: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderLight },
  commentAuthor: { fontSize: 12, fontWeight: "800", color: colors.textInk, marginBottom: 2 },
  inputBar: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, marginTop: spacing.md },
  textInput: {
    flex: 1,
    backgroundColor: colors.inputBackground,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
    maxHeight: 120,
    ...typography.body,
    fontSize: 14,
    color: colors.textInk,
  },
  sendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center" },
  sendBtnDisabled: { opacity: 0.5 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", padding: spacing.lg },
  dialog: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: spacing.lg },
  dialogInput: { flex: 0, minHeight: 90, textAlignVertical: "top" },
  dialogButtons: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm, marginTop: spacing.lg },
  dialogCancel: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2, borderRadius: radii.full, backgroundColor: colors.bluePastel },
  dialogOk: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 2, borderRadius: radii.full, backgroundColor: colors.navy, minWidth: 110, alignItems: "center" },
});
