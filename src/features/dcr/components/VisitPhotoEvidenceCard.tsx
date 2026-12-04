import React, { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { VISIT_PHOTO_UPLOAD_ENABLED } from "../../../shared/config/features";
import { colors, radii, spacing } from "../../../shared/theme/tokens";
import { captureVisitPhoto } from "../../../shared/utils/capturePhoto";
import { getCurrentGeoLocation, type GeoLocationResult } from "../../../shared/utils/location";
import { LocationStampedPhoto } from "./LocationStampedPhoto";

export interface VisitPhotoEvidence {
  uri: string;
  /** When the photo was taken (device clock, ISO). */
  capturedAt: string;
  /** The GPS fix taken right after the photo. */
  location: GeoLocationResult;
}

interface Props {
  permissionMessage: string;
  onChange: (evidence: VisitPhotoEvidence | null) => void;
}

type Phase = "empty" | "locating" | "ready" | "gps_error";

/**
 * Camera + GPS evidence for a visit: real camera photo, a fresh GPS fix, a readable address (only if one was
 * really resolved), and a map preview. The evidence is only handed to the screen once BOTH the photo and the
 * location exist. Nothing is uploaded here: see VISIT_PHOTO_UPLOAD_ENABLED.
 */
export function VisitPhotoEvidenceCard({ permissionMessage, onChange }: Props) {
  const [phase, setPhase] = useState<Phase>("empty");
  const [uri, setUri] = useState<string | null>(null);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [location, setLocation] = useState<GeoLocationResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const locate = async (photoUri: string, takenAt: string) => {
    setPhase("locating");
    setMessage(null);
    try {
      const geo = await getCurrentGeoLocation();
      setLocation(geo);
      setPhase("ready");
      onChange({ uri: photoUri, capturedAt: takenAt, location: geo });
    } catch (err) {
      setLocation(null);
      setPhase("gps_error");
      setMessage(err instanceof Error ? err.message : "Could not read your location.");
      onChange(null);
    }
  };

  const capture = async () => {
    const photoUri = await captureVisitPhoto(permissionMessage);
    if (!photoUri) return; // cancelled, denied or camera error: the helper already told the user
    const takenAt = new Date().toISOString();
    setUri(photoUri);
    setCapturedAt(takenAt);
    onChange(null); // a new photo invalidates any earlier evidence until its location is known
    await locate(photoUri, takenAt);
  };

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Feather name="camera" size={16} color={colors.brandBlue} />
        <Text style={styles.title}>Visit Photo with Location</Text>
      </View>

      {!VISIT_PHOTO_UPLOAD_ENABLED && (
        <View style={styles.notice}>
          <Feather name="info" size={14} color={colors.warning} />
          <Text style={styles.noticeText}>
            Preview only. The photo is not uploaded or saved with the visit yet; only the visit's GPS position is saved.
          </Text>
        </View>
      )}

      {uri && capturedAt && location && phase === "ready" ? (
        <LocationStampedPhoto
          photoUri={uri}
          stamp={{
            latitude: location.latitude,
            longitude: location.longitude,
            accuracy: location.accuracy,
            accuracyKnown: location.accuracyKnown,
            address: location.address,
            addressResolved: location.addressResolved,
            capturedAt,
          }}
        />
      ) : null}

      {phase === "locating" && (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={colors.brandBlue} />
          <Text style={styles.muted}>Getting your current location…</Text>
        </View>
      )}

      {phase === "gps_error" && (
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.error}>{message}</Text>
          <Text style={styles.muted}>The photo is not accepted as evidence without a location.</Text>
          {uri && capturedAt ? (
            <TouchableOpacity style={styles.secondary} onPress={() => void locate(uri, capturedAt)} accessibilityRole="button">
              <Feather name="map-pin" size={14} color={colors.brandBlue} />
              <Text style={styles.secondaryText}>Retry location</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      <TouchableOpacity
        style={styles.primary}
        onPress={() => void capture()}
        disabled={phase === "locating"}
        accessibilityRole="button"
        accessibilityLabel={uri ? "Retake photo" : "Capture photo"}
      >
        <Feather name={uri ? "refresh-cw" : "camera"} size={16} color="#fff" />
        <Text style={styles.primaryText}>{uri ? "Retake Photo" : "Capture Photo"}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { fontSize: 14, fontWeight: "700", color: colors.navy },
  notice: { flexDirection: "row", gap: spacing.sm, backgroundColor: colors.warningPastel, borderRadius: radii.md, padding: spacing.sm },
  noticeText: { flex: 1, fontSize: 12, color: colors.textInk ?? colors.navy },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  muted: { fontSize: 13, color: colors.textMuted, flexShrink: 1 },
  error: { fontSize: 13, color: colors.accentRed },
  primary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, minHeight: 46, borderRadius: radii.md, backgroundColor: colors.brandBlue },
  primaryText: { fontSize: 14, fontWeight: "700", color: "#fff" },
  secondary: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  secondaryText: { fontSize: 13, fontWeight: "700", color: colors.brandBlue },
});
