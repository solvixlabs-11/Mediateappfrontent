import React, { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, radii, spacing } from "../../../shared/theme/tokens";
import { captureVisitPhoto } from "../../../shared/utils/capturePhoto";
import { getCurrentGeoLocation, type GeoLocationResult } from "../../../shared/utils/location";
import { LocationStampedPhoto } from "./LocationStampedPhoto";

export interface VisitPhotoEvidence {
  uri: string;
  /** When the photo was taken (device clock, ISO). */
  capturedAt: string;
  /** The GPS fix (with reverse-geocoded address) taken right after the photo. */
  location: GeoLocationResult;
}

interface Props {
  evidence: VisitPhotoEvidence | null;
  /** The photo with its location, or null (none yet, removed, or its location is still missing). Nothing is
   *  uploaded here: the visit screen uploads it right after the visit is saved and the server burns the stamp in. */
  onChange: (evidence: VisitPhotoEvidence | null) => void;
  permissionMessage: string;
  title?: string;
  disabled?: boolean;
}

type Phase = "empty" | "locating" | "ready" | "gps_error";

/** Capture Visit Photo: camera, automatic GPS + address, stamped preview (map, Lat/Lng, address), retake, remove. */
export function VisitPhotoEvidenceCard({
  evidence,
  onChange,
  permissionMessage,
  title = "Capture Visit Photo",
  disabled = false,
}: Props) {
  const [phase, setPhase] = useState<Phase>(evidence ? "ready" : "empty");
  const [pending, setPending] = useState<{ uri: string; capturedAt: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const locate = async (uri: string, capturedAt: string) => {
    setPhase("locating");
    setMessage(null);
    try {
      const location = await getCurrentGeoLocation();
      setPending(null);
      setPhase("ready");
      onChange({ uri, capturedAt, location });
    } catch (err) {
      setPending({ uri, capturedAt });
      setPhase("gps_error");
      setMessage(err instanceof Error ? err.message : "Could not read your location.");
      onChange(null);
    }
  };

  const capture = async () => {
    // cancelled / permission denied / camera error: the helper already told the user and returns null
    const uri = await captureVisitPhoto(permissionMessage);
    if (!uri) return;
    onChange(null); // a new photo replaces the old one only once its location is known
    await locate(uri, new Date().toISOString());
  };

  const remove = () => {
    setPending(null);
    setMessage(null);
    setPhase("empty");
    onChange(null);
  };

  const busy = disabled || phase === "locating";
  const hasPhoto = Boolean(evidence) || Boolean(pending);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Feather name="camera" size={16} color={colors.brandBlue} />
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.optional}>Optional</Text>
      </View>

      {evidence && phase === "ready" ? (
        <LocationStampedPhoto
          photoUri={evidence.uri}
          stamp={{
            latitude: evidence.location.latitude,
            longitude: evidence.location.longitude,
            accuracy: evidence.location.accuracy,
            accuracyKnown: evidence.location.accuracyKnown,
            address: evidence.location.address,
            addressResolved: evidence.location.addressResolved,
            capturedAt: evidence.capturedAt,
          }}
        />
      ) : null}

      {phase === "locating" && (
        <View style={styles.row}>
          <ActivityIndicator size="small" color={colors.brandBlue} />
          <Text style={styles.muted}>Getting your location and address…</Text>
        </View>
      )}

      {phase === "gps_error" && (
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.error}>{message}</Text>
          <Text style={styles.muted}>The photo needs your location. Turn on GPS and retry, or remove the photo.</Text>
          {pending ? (
            <TouchableOpacity style={styles.secondary} onPress={() => void locate(pending.uri, pending.capturedAt)}
              disabled={busy} accessibilityRole="button">
              <Feather name="map-pin" size={14} color={colors.brandBlue} />
              <Text style={styles.secondaryText}>Retry location</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {hasPhoto ? (
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.secondary, busy && styles.off]} onPress={() => void capture()} disabled={busy}
            accessibilityRole="button" accessibilityLabel="Retake photo">
            <Feather name="refresh-cw" size={14} color={colors.brandBlue} />
            <Text style={styles.secondaryText}>Retake</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secondary, busy && styles.off]} onPress={remove} disabled={busy}
            accessibilityRole="button" accessibilityLabel="Remove photo">
            <Feather name="trash-2" size={14} color={colors.accentRed} />
            <Text style={[styles.secondaryText, { color: colors.accentRed }]}>Remove</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={[styles.primary, busy && styles.off]} onPress={() => void capture()} disabled={busy}
          accessibilityRole="button" accessibilityLabel="Capture photo">
          <Feather name="camera" size={16} color="#fff" />
          <Text style={styles.primaryText}>Capture Photo</Text>
        </TouchableOpacity>
      )}

      {evidence && phase === "ready" ? (
        <Text style={styles.muted}>The location stamp is saved inside the photo when you submit the visit.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.lg, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.navy },
  optional: { fontSize: 11, color: colors.textMuted },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.lg },
  muted: { fontSize: 12, color: colors.textMuted, flexShrink: 1 },
  error: { fontSize: 13, color: colors.accentRed },
  primary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, minHeight: 46, borderRadius: radii.md, backgroundColor: colors.brandBlue },
  primaryText: { fontSize: 14, fontWeight: "700", color: "#fff" },
  secondary: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  secondaryText: { fontSize: 13, fontWeight: "700", color: colors.brandBlue },
  off: { opacity: 0.5 },
});
