import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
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

      <View style={styles.logoCard}>
        <Image
          source={require("../../../../assets/logo.png")}
          style={styles.logoImage}
          resizeMode="contain"
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  hero: {
    paddingTop: 64,
    paddingBottom: 56,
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
  logoCard: {
    marginTop: 20,
    width: 240,
    height: 110,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
  },
  logoImage: { width: "100%", height: "100%" },
});
