import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { colors } from "../../../theme";

/** Top of the login screen: brand gradient, soft decorative circles, logo and greeting. */
export const LoginHeroBanner: React.FC = () => (
  <LinearGradient colors={colors.navyGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
    <View style={[styles.circle, styles.circleLarge]} />
    <View style={[styles.circle, styles.circleSmall]} />
    <View style={styles.accentBar} />

    <View style={styles.logoCard}>
      <Image
        source={require("../../../../assets/logo.png")}
        style={styles.logoImage}
        resizeMode="contain"
        accessibilityLabel="Mediate Healthcare"
      />
    </View>

    <Text style={styles.greeting}>Welcome to Mediate</Text>
    <Text style={styles.tagline}>Field force app for medical representatives</Text>
  </LinearGradient>
);

const styles = StyleSheet.create({
  hero: {
    paddingTop: 64,
    paddingBottom: 72,
    paddingHorizontal: 24,
    alignItems: "center",
    overflow: "hidden",
  },
  circle: {
    position: "absolute",
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  circleLarge: { width: 260, height: 260, top: -110, right: -90 },
  circleSmall: { width: 160, height: 160, bottom: -50, left: -60 },
  accentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: colors.accentRed,
  },
  logoCard: {
    width: 220,
    height: 96,
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  logoImage: { width: "100%", height: "100%" },
  greeting: {
    marginTop: 22,
    color: "#FFFFFF",
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  tagline: {
    marginTop: 4,
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
  },
});
