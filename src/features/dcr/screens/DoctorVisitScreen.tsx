import React, { useRef, useEffect, useState } from "react";
import {
  ActivityIndicator,
  PixelRatio,
  Dimensions,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather, Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import { VisitPhotoEvidenceCard, type VisitPhotoEvidence } from "../components/VisitPhotoEvidenceCard";
import { newPhotoUuid, uploadVisitPhotoWithRetry } from "../utils/visitPhoto";
import { DoctorDto, customersApi } from "../../customers/api/customersApi";
import { dcrApi } from "../api/dcrApi";
import { useAuthStore } from "../../auth/store";
import { SelectedCustomerVisitInfo } from "../components/SelectedCustomerVisitInfo";
import { useCurrentLocation } from "../../../shared/hooks/useCurrentLocation";
import { getTodayDateIST } from "../../../shared/utils/date";
import { describeGeofenceResult } from "../../../shared/utils/location";
import { RootStackParamList } from "../../../navigation/types";
import { WorkingWithManagerSection } from "../components/WorkingWithManagerSection";
import { useWorkingWithManager } from "../hooks/useWorkingWithManager";
import { workingWithPayload } from "../utils/workingWith";
import { DoctorSearchModal } from "../components/DoctorSearchModal";
import { CallPurposePicker } from "../components/CallPurposePicker";
import {
  DEFAULT_CALL_PURPOSE,
  type CallPurposeKey,
} from "../utils/callPurposes";
import { ScreenHeader } from "../../../shared/components/ScreenHeader";
import { colors, radii, spacing, typography, shadows } from "../../../theme";
import { formatDoctorName } from "../../../shared/utils/doctorName";
import { ratingNeedsFollowUp, ratingRemark } from "../utils/rating";
import { AppAlert } from "../../../shared/components/alert";

const STEPS = [
  { id: 1, title: "Visit Type", icon: "check-circle" as const },
  { id: 2, title: "Call Details", icon: "file-text" as const },
  { id: 3, title: "Photo & Rating", icon: "camera" as const },
];

export function DoctorVisitScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "DoctorVisit">>();
  const user = useAuthStore((s) => s.user);

  // 3-Step Wizard
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Step 1: Visit Type
  const [selectedVisitType, setSelectedVisitType] = useState<CallPurposeKey>(DEFAULT_CALL_PURPOSE);

  // Step 2: Visiting Details
  const [visitingDate] = useState<string>(
    new Date()
      .toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
      .replace(/\//g, "-")
  );

  // Working With (Companion / Joint Manager)
  // Only the MR's own assigned manager (GET /hierarchy/me); the server rejects any other.
  const { state: managerState, reload: reloadManager } = useWorkingWithManager();
  const [workedWithManager, setWorkedWithManager] = useState(false);
  const workingWith =
    workedWithManager && managerState.status === "ready" && managerState.kind === "manager"
      ? managerState.manager
      : null;

  // Doctor Selection
  const [doctorsList, setDoctorsList] = useState<DoctorDto[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<DoctorDto | null>(null);
  const [isDoctorPickerOpen, setIsDoctorPickerOpen] = useState(false);
  const [doctorSearchQuery, setDoctorSearchQuery] = useState("");

  // Step 3: Photo Capture & Analysis
  const [photo, setPhoto] = useState<VisitPhotoEvidence | null>(null);
  const photoUuid = useRef(newPhotoUuid());
  const [rating, setRating] = useState<number>(0);
  const [remarks, setRemarks] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Real GPS location (never a made-up default; see useCurrentLocation)
  const gps = useCurrentLocation();
  const submitUuid = useRef(`dcr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  // Load backend data
  useEffect(() => {
    // 1. Load Doctors
    customersApi
      .listDoctors()
      .then((docs) => {
        setDoctorsList(docs || []);
      })
      .catch(() => {
        setDoctorsList([]);
      });


  }, []);

  // Pre-fill doctor if passed from PlanVisitsScreen
  useEffect(() => {
    if (route.params?.initialCustomerId && doctorsList.length > 0) {
      const found = doctorsList.find((d) => d.id === route.params?.initialCustomerId);
      if (found) {
        setSelectedDoctor(found);
      }
    }
  }, [route.params, doctorsList]);


  // Submit DCR Visit
  const handleSubmitDcr = async () => {
    if (!selectedDoctor) {
      AppAlert.alert("Doctor Required", "Please select a doctor for this visit.");
      setCurrentStep(2);
      return;
    }

    let geo: Awaited<ReturnType<typeof gps.ensureFresh>>;
    try {
      geo = await gps.ensureFresh();
    } catch (err) {
      AppAlert.alert(
        "Location Required",
        err instanceof Error ? err.message : "Turn on GPS and allow location access to submit a visit.",
        [{ text: "Cancel", style: "cancel" }, { text: "Retry", onPress: () => void gps.refresh() }],
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        dcr_date: getTodayDateIST(),
        customer_type: "DOCTOR",
        doctor_id: selectedDoctor.id,
        planned_visit_id: route.params?.initialPlannedVisitId || null,
        // Only a Group Call can be joined by the Manager; Regular and Reminder calls are made alone
        ...workingWithPayload(selectedVisitType === "GROUP" ? workingWith : null),
        call_purpose: selectedVisitType,
        call_time: new Date().toISOString(),
        call_duration_minutes: 15,
        latitude: geo.latitude,
        longitude: geo.longitude,
        location_accuracy: geo.accuracyKnown ? geo.accuracy : undefined,
        location_timestamp: new Date(geo.timestamp).toISOString(),
        is_mock_location: geo.mock_location_flag,
        // Stable per screen visit: a retry or double tap cannot create a duplicate visit
        client_uuid: submitUuid.current,
        remarks: remarks || ratingRemark(rating, "Doctor call"),
        post_call_analysis: {
          doctor_feedback: remarks,
          call_outcome: rating >= 4 ? "HIGHLY_INTERESTED" : "MODERATE",
          prescription_commitment: rating >= 4 ? "HIGH" : "MEDIUM",
          follow_up_required: ratingNeedsFollowUp(rating),
        },
      };

      const saved = await dcrApi.submitDcr(payload);
      const photoSaved = photo
        ? await uploadVisitPhotoWithRetry(saved.id, {
            uri: photo.uri,
            uuid: photoUuid.current,
            capturedAt: photo.capturedAt,
            latitude: photo.location.latitude,
            longitude: photo.location.longitude,
            accuracy: photo.location.accuracyKnown ? photo.location.accuracy : null,
            address: photo.location.addressResolved ? photo.location.address : null,
          })
        : null;
      AppAlert.alert(
        "Doctor Visit Submitted 🎉",
        `Doctor call for ${formatDoctorName(selectedDoctor.full_name)} has been recorded. ${describeGeofenceResult(saved)}${photoSaved === true ? " Photo attached." : photoSaved === false ? " Photo was not attached." : ""}`,
        [{ text: "OK", onPress: () => navigation.goBack() }]
      );
    } catch (err: any) {
      AppAlert.alert(
        "Error Submitting Visit",
        err?.response?.data?.detail || "Please check your inputs and try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredDoctors = doctorsList.filter(
    (d) =>
      d.full_name.toLowerCase().includes(doctorSearchQuery.toLowerCase().trim()) ||
      (d.specialization &&
        d.specialization.toLowerCase().includes(doctorSearchQuery.toLowerCase().trim()))
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <StatusBar style="light" />

      {/* Signature Navy Header */}
      <ScreenHeader
        title="Doctor Visit"
        subtitle={`Step ${currentStep} of 3 • ${STEPS[currentStep - 1].title}`}
        variant="navy"
        onBack={() => {
          if (currentStep > 1) setCurrentStep(currentStep - 1);
          else if (selectedDoctor || remarks.trim() || rating > 0) {
            AppAlert.alert("Discard this visit?", "The details you entered will be lost.", [
              { text: "Keep editing", style: "cancel" },
              { text: "Discard", style: "destructive", onPress: () => navigation.goBack() },
            ]);
          } else navigation.goBack();
        }}
        rightElement={
          <View style={styles.stepBadge}>
            <Text style={styles.stepBadgeText}>{currentStep}/3</Text>
          </View>
        }
      />

      {/* Modern Stepper Indicator */}
      <View style={styles.stepperContainer}>
        {STEPS.map((s, idx) => {
          const isActive = s.id === currentStep;
          const isDone = s.id < currentStep;
          return (
            <React.Fragment key={s.id}>
              <TouchableOpacity
                style={[
                  styles.stepPill,
                  isActive && styles.stepPillActive,
                  isDone && styles.stepPillDone,
                ]}
                onPress={() => setCurrentStep(s.id)}
                activeOpacity={0.7}
              >
                <View
                  style={[
                    styles.stepIconCircle,
                    isActive && styles.stepIconCircleActive,
                    isDone && styles.stepIconCircleDone,
                  ]}
                >
                  {isDone ? (
                    <Feather name="check" size={12} color={colors.surface} />
                  ) : (
                    <Feather
                      name={s.icon}
                      size={12}
                      color={isActive ? colors.surface : colors.textMuted}
                    />
                  )}
                </View>
                <Text
                  style={[
                    styles.stepPillText,
                    isActive && styles.stepPillTextActive,
                    isDone && styles.stepPillTextDone,
                  ]}
                  numberOfLines={1}
                >
                  {s.title}
                </Text>
              </TouchableOpacity>
              {idx < STEPS.length - 1 && (
                <View
                  style={[
                    styles.stepConnectorLine,
                    isDone && styles.stepConnectorLineDone,
                  ]}
                />
              )}
            </React.Fragment>
          );
        })}
      </View>

      {/* Step Content */}
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* ================= STEP 1: SELECT TYPES OF VISIT ================= */}
        {currentStep === 1 && (
          <View style={{ gap: spacing.lg }}>
            <View style={styles.sectionCard}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardIconBox}>
                  <Feather name="check-circle" size={16} color={colors.brandBlue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Select Call Purpose</Text>
                  <Text style={styles.cardSubtitle}>Group, regular or reminder call</Text>
                </View>
              </View>

              <CallPurposePicker
                customerType="DOCTOR"
                value={selectedVisitType}
                onChange={(v) => {
                  setSelectedVisitType(v);
                  if (v !== "GROUP") setWorkedWithManager(false); // Regular / Reminder calls are made alone
                }}
              />
            </View>
          </View>
        )}

        {/* ================= STEP 2: VISITING DETAILS ================= */}
        {currentStep === 2 && (
          <View style={{ gap: spacing.lg }}>
            <View style={styles.sectionCard}>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.cardIconBox, { backgroundColor: colors.tealPastel }]}>
                  <Feather name="file-text" size={16} color={colors.teal} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Visiting Details</Text>
                  <Text style={styles.cardSubtitle}>Date, accompanying manager & target doctor</Text>
                </View>
              </View>

              {/* Visiting Date */}
              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>Visiting Date</Text>
                <View style={styles.readOnlyField}>
                  <Feather name="calendar" size={16} color={colors.textMuted} />
                  <Text style={styles.readOnlyText}>{visitingDate}</Text>
                </View>
              </View>

              {/* Working With Section with '+' Icon */}
              {selectedVisitType === "GROUP" && (
                <View style={styles.fieldBlock}>
                  <WorkingWithManagerSection
                    state={managerState}
                    selected={workedWithManager}
                    onToggle={setWorkedWithManager}
                    onRetry={reloadManager}
                  />
                </View>
              )}

              {/* Doctor Picker */}
              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabelPrimary}>
                  Select Doctor <Text style={styles.required}>*</Text>
                </Text>
                <TouchableOpacity
                  style={[styles.dropdownField, !selectedDoctor && styles.dropdownFieldError]}
                  onPress={() => setIsDoctorPickerOpen(true)}
                  activeOpacity={0.7}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.dropdownValue, !selectedDoctor && { color: colors.textFaint }]}>
                      {selectedDoctor
                        ? formatDoctorName(selectedDoctor.full_name).toUpperCase()
                        : "Choose Doctor from Directory..."}
                    </Text>
                    {selectedDoctor?.specialization ? (
                      <Text style={styles.dropdownSubtext}>
                        {selectedDoctor.specialization} • {selectedDoctor.category || "Tier A"}
                      </Text>
                    ) : null}
                  </View>
                  <Feather name="chevron-down" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {/* Location status (distance to the customer is verified by the server on submit) */}
                {selectedDoctor && (
                  <View style={[styles.geofencePill, !gps.location && gps.status !== "loading" && { backgroundColor: colors.accentRedPastel }]}>
                    <Feather name="navigation" size={12} color={gps.location ? colors.successGreen : gps.status === "loading" ? colors.textMuted : colors.accentRed} />
                    <Text style={[styles.geofenceText, !gps.location && gps.status !== "loading" && { color: colors.accentRed }]}>
                      {gps.location
                        ? gps.location.accuracyKnown ? `Location detected • ±${Math.round(gps.location.accuracy)} m accuracy` : "Location detected"
                        : gps.status === "loading"
                          ? "Detecting your location..."
                          : "Location unavailable — enable GPS to submit"}
                    </Text>
                  </View>
                )}

                {selectedDoctor && (
                  <SelectedCustomerVisitInfo
                    customerType="DOCTOR"
                    customerId={selectedDoctor.id}
                    customerName={selectedDoctor.full_name}
                    target={{
                      latitude: selectedDoctor.latitude,
                      longitude: selectedDoctor.longitude,
                      address: selectedDoctor.address,
                    }}
                  />
                )}
              </View>
            </View>
          </View>
        )}

        {/* ================= STEP 3: PHOTO & RATING ================= */}
        {currentStep === 3 && (
          <View style={{ gap: spacing.lg }}>
            {/* Photo Capture Card */}
            <VisitPhotoEvidenceCard
                evidence={photo}
                permissionMessage="Camera access is needed to capture doctor call photo."
                disabled={isSubmitting}
                onChange={(evidence) => {
                  if (evidence) photoUuid.current = newPhotoUuid();
                  setPhoto(evidence);
                }}
              />

            {/* Remarks & Rating Card */}
            <View style={styles.sectionCard}>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.cardIconBox, { backgroundColor: colors.successGreenPastel }]}>
                  <Feather name="star" size={16} color={colors.successGreen} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Call Feedback & Rating</Text>
                  <Text style={styles.cardSubtitle}>Doctor reception and feedback</Text>
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <Text style={styles.fieldLabel}>Visit Remarks / Discussion</Text>
                <TextInput
                  style={[styles.inputField, styles.textArea]}
                  placeholder="Discussion points and doctor feedback..."
                  placeholderTextColor={colors.textFaint}
                  value={remarks}
                  onChangeText={setRemarks}
                  multiline
                  numberOfLines={3}
                />
              </View>

              <View style={styles.starsWrapper}>
                <Text style={styles.ratingPrompt}>Rate Doctor Call Response</Text>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity
                      key={star}
                      onPress={() => setRating(star)}
                      activeOpacity={0.7}
                      style={styles.starTouch}
                    >
                      <Ionicons
                        name={star <= rating ? "star" : "star-outline"}
                        size={36}
                        color={star <= rating ? "#F59E0B" : colors.border}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Modern Docked Bottom Bar */}
      <View style={styles.bottomBar}>
        {currentStep > 1 ? (
          <TouchableOpacity
            style={styles.prevBtn}
            onPress={() => setCurrentStep(currentStep - 1)}
            activeOpacity={0.8}
          >
            <Feather name="arrow-left" size={16} color={colors.textInk} />
            <Text style={styles.prevBtnText}>Previous</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}

        <View style={styles.stepIndicatorTextContainer}>
          {PixelRatio.getFontScale() <= 1.25 && (
            <Text style={styles.stepCurrentLabel} numberOfLines={1}>STEP {currentStep} OF 3</Text>
          )}
        </View>

        {currentStep < 3 ? (
          <TouchableOpacity
            style={styles.nextBtn}
            onPress={() => {
              if (currentStep === 2 && !selectedDoctor) {
                AppAlert.alert("Doctor Required", "Please select a Doctor before proceeding.");
                return;
              }
              setCurrentStep(currentStep + 1);
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.nextBtnText}>Next</Text>
            <Feather name="arrow-right" size={16} color={colors.surface} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.finishBtn, isSubmitting && { opacity: 0.7 }]}
            onPress={handleSubmitDcr}
            disabled={isSubmitting}
            activeOpacity={0.8}
          >
            {isSubmitting ? (
              <ActivityIndicator color={colors.surface} size="small" />
            ) : (
              <>
                <Feather name="check" size={16} color={colors.surface} />
                <Text style={styles.finishBtnText}>Finish & Log Call</Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>

      {/* 3. Searchable Doctor Picker Modal */}
      <DoctorSearchModal
        visible={isDoctorPickerOpen}
        doctors={filteredDoctors}
        searchQuery={doctorSearchQuery}
        onSearchChange={setDoctorSearchQuery}
        onSelect={(item) => {
          setSelectedDoctor(item);
          setIsDoctorPickerOpen(false);
        }}
        onClose={() => setIsDoctorPickerOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  stepBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  stepBadgeText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: "800",
  },
  stepperContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  stepPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: colors.inputBackground,
    gap: 6,
  },
  stepPillActive: {
    backgroundColor: colors.bluePastel,
  },
  stepPillDone: {
    backgroundColor: colors.tealPastel,
  },
  stepIconCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.borderLight,
    alignItems: "center",
    justifyContent: "center",
  },
  stepIconCircleActive: {
    backgroundColor: colors.brandBlue,
  },
  stepIconCircleDone: {
    backgroundColor: colors.teal,
  },
  stepPillText: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
  },
  stepPillTextActive: {
    color: colors.brandBlue,
    fontWeight: "800",
  },
  stepPillTextDone: {
    color: colors.teal,
    fontWeight: "800",
  },
  stepConnectorLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.borderLight,
    marginHorizontal: 4,
  },
  stepConnectorLineDone: {
    backgroundColor: colors.teal,
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxxl * 2,
  },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadows.soft,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  cardIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.bluePastel,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    ...typography.heading,
    fontSize: 16,
    fontWeight: "800",
    color: colors.textInk,
  },
  cardSubtitle: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textMuted,
  },
  visitTypeList: {
    gap: spacing.md,
  },
  visitTypeCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.inputBackground,
    borderWidth: 1.5,
    borderColor: colors.borderLight,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: spacing.md,
  },
  visitTypeCardSelected: {
    backgroundColor: colors.bluePastel,
    borderColor: colors.brandBlue,
  },
  visitTypeIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  visitTypeIconBoxSelected: {
    backgroundColor: colors.brandBlue,
  },
  visitTypeTitle: {
    ...typography.heading,
    fontSize: 14,
    fontWeight: "700",
    color: colors.textInk,
  },
  visitTypeTitleSelected: {
    color: colors.brandBlue,
    fontWeight: "800",
  },
  visitTypeSub: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brandBlue,
    alignItems: "center",
    justifyContent: "center",
  },
  radioEmpty: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.border,
  },
  fieldBlock: {
    marginBottom: spacing.md,
  },
  fieldLabel: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.navy,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  fieldLabelPrimary: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.navy,
    marginBottom: 6,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  required: {
    color: colors.accentRed,
  },
  readOnlyField: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.inputBackground,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  readOnlyText: {
    ...typography.body,
    fontSize: 14,
    color: colors.textInk,
    fontWeight: "600",
  },
  workingWithHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 8,
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  addManagerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  addManagerText: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.brandBlue,
  },
  workingWithCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.bluePastel,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.brandBlue,
  },
  workingAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  workingName: {
    ...typography.body,
    fontSize: 14,
    fontWeight: "700",
    color: colors.textInk,
  },
  workingHq: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textMuted,
  },
  removeBtn: {
    padding: 4,
  },
  emptyManagerCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.inputBackground,
    borderRadius: radii.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    gap: spacing.sm,
  },
  emptyManagerText: {
    ...typography.body,
    fontSize: 13,
    color: colors.textMuted,
  },
  dropdownField: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.inputBackground,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  dropdownFieldError: {
    borderColor: colors.accentRed,
  },
  dropdownValue: {
    ...typography.body,
    fontSize: 14,
    color: colors.textInk,
    fontWeight: "600",
  },
  dropdownSubtext: {
    ...typography.caption,
    fontSize: 12,
    color: colors.brandBlue,
    marginTop: 2,
    fontWeight: "700",
  },
  geofencePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
    backgroundColor: colors.successGreenPastel,
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  geofenceText: {
    ...typography.caption,
    fontSize: 11,
    fontWeight: "700",
    color: colors.successGreen,
  },
  photoDashedBox: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.orange,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.inputBackground,
    overflow: "hidden",
    minHeight: 180,
  },
  photoPreviewWrapper: {
    width: "100%",
    height: 180,
    borderRadius: radii.lg,
    overflow: "hidden",
    position: "relative",
  },
  capturedPhoto: {
    width: "100%",
    height: "100%",
    resizeMode: "cover",
  },
  retakeBadge: {
    position: "absolute",
    bottom: 10,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(15, 21, 56, 0.85)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    gap: 6,
  },
  retakeText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: "700",
  },
  photoPlaceholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  cameraIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.orangePastel,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  photoTapText: {
    ...typography.heading,
    fontSize: 15,
    fontWeight: "800",
    color: colors.textInk,
  },
  photoHintText: {
    ...typography.caption,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 4,
  },
  inputField: {
    backgroundColor: colors.inputBackground,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
    fontSize: 14,
    color: colors.textInk,
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: "top",
  },
  starsWrapper: {
    alignItems: "center",
    paddingTop: spacing.md,
  },
  ratingPrompt: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "700",
    color: colors.textMuted,
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  starsRow: {
    flexDirection: "row",
    gap: 8,
  },
  starTouch: {
    padding: 4,
  },
  bottomBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    ...shadows.soft,
  },
  prevBtn: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.lg,
    backgroundColor: colors.inputBackground,
  },
  prevBtnText: {
    ...typography.caption,
    fontSize: 13,
    fontWeight: "700",
    color: colors.textInk,
  },
  stepIndicatorTextContainer: {
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
  },
  stepCurrentLabel: {
    ...typography.caption,
    fontSize: 12,
    fontWeight: "800",
    color: colors.textMuted,
    letterSpacing: 0.5,
  },
  nextBtn: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.navy,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radii.lg,
    ...shadows.soft,
  },
  nextBtnText: {
    ...typography.button,
    fontSize: 14,
    fontWeight: "800",
    color: colors.surface,
  },
  finishBtn: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.successGreen,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radii.lg,
    ...shadows.soft,
  },
  finishBtnText: {
    ...typography.button,
    fontSize: 14,
    fontWeight: "800",
    color: colors.surface,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.backdrop,
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  pickerCard: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    ...shadows.medium,
  },
  pickerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  pickerTitle: {
    ...typography.heading,
    fontSize: 16,
    fontWeight: "800",
    color: colors.textInk,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  itemName: {
    ...typography.body,
    fontSize: 14,
    color: colors.textInk,
    fontWeight: "600",
  },
  itemNameActive: {
    color: colors.brandBlue,
    fontWeight: "800",
  },
});
