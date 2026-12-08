import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, radii, typography } from "../../../theme";

interface LoginHeroBannerProps {
  isServerOnline: boolean | null;
  onCheckServer?: () => void;
}

/** Navy top area of the login screen: brand name, tagline and server status. */
export const LoginHeroBanner: React.FC<LoginHeroBannerProps> = ({ isServerOnline, onCheckServer }) => {
  const statusLabel =
    isServerOnline === null ? "Checking server..." : isServerOnline ? "Server online" : "Server offline";
  const dotColor =
    isServerOnline === null ? colors.textFaint : isServerOnline ? colors.successGreen : colors.accentRed;

  return (
    <View style={styles.hero}>
      <TouchableOpacity
        style={styles.statusPill}
        onPress={onCheckServer}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel="Check server connection"
      >
        <View style={[styles.dot, { backgroundColor: dotColor }]} />
        <Text style={styles.statusText}>{statusLabel}</Text>
      </TouchableOpacity>

      <Text style={styles.brand}>MEDIATE</Text>
      <Text style={styles.tagline}>MR Reporting App</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  hero: {
    paddingTop: 64,
    paddingBottom: 72,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  statusPill: {
    position: "absolute",
    top: 48,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.translucentWhite,
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusText: { ...typography.caption, color: colors.textLight, fontSize: 11 },
  brand: {
    marginTop: 40,
    color: colors.textLight,
    fontSize: 34,
    fontWeight: "900",
    letterSpacing: 2,
  },
  tagline: { ...typography.caption, color: colors.emailSubtitle, marginTop: 6, fontSize: 14 },
});
