import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colors } from "../../../shared/theme/tokens";

interface SplashScreenProps {
  /** True once the app can render its first real screen (fonts loaded, sign-in phase decided). */
  ready: boolean;
  onFinish: () => void;
}

/** Shown at least this long, so the logo fades in instead of flickering on a fast phone. */
const MIN_VISIBLE_MS = 800;
/** Safety net: never keep the user here longer than this, even if a startup step stalls (the sign-in
 * screens handle a not-yet-decided phase themselves). */
const MAX_VISIBLE_MS = 6000;

export const SplashScreen: React.FC<SplashScreenProps> = ({ ready, onFinish }) => {
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const barWidth = useRef(new Animated.Value(0)).current;
  const [minElapsed, setMinElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    const minTimer = setTimeout(() => setMinElapsed(true), MIN_VISIBLE_MS);
    const maxTimer = setTimeout(() => setTimedOut(true), MAX_VISIBLE_MS);
    return () => {
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, []);

  // Leave as soon as the app is actually ready: complete the bar quickly, then hand over.
  useEffect(() => {
    if (finishedRef.current || !((ready && minElapsed) || timedOut)) return;
    finishedRef.current = true;
    barWidth.stopAnimation();
    Animated.timing(barWidth, { toValue: 1, duration: 150, useNativeDriver: false }).start(() => onFinish());
  }, [ready, minElapsed, timedOut, barWidth, onFinish]);

  useEffect(() => {
    // Logo fades in and scales up (0 → 800ms)
    Animated.parallel([
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.spring(logoScale, {
        toValue: 1,
        friction: 6,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();

    // Tagline fades in
    Animated.timing(taglineOpacity, {
      toValue: 1,
      duration: 500,
      delay: 300,
      useNativeDriver: true,
    }).start();

    // Loading bar creeps towards 90 % while startup work runs; it completes when the app is ready.
    Animated.timing(barWidth, {
      toValue: 0.9,
      duration: 1500,
      useNativeDriver: false,
    }).start();
  }, [logoOpacity, logoScale, taglineOpacity, barWidth]);

  return (
    <View style={styles.container}>
      {/* Logo - Simple, full width */}
      <Animated.View
        style={[
          styles.logoContainer,
          {
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
          },
        ]}
      >
        <Image
          source={require("../../../../assets/logo.png")}
          style={styles.logo}
          resizeMode="contain"
        />
      </Animated.View>

      {/* Tagline */}
      <Animated.Text style={[styles.tagline, { opacity: taglineOpacity }]}>
        Intelligent Pharma CRM & Field Automation
      </Animated.Text>

      {/* Simple Loading Bar */}
      <View style={styles.loadingBarContainer}>
        <Animated.View
          style={[
            styles.loadingBar,
            {
              width: barWidth.interpolate({
                inputRange: [0, 1],
                outputRange: ["0%", "100%"],
              }),
            },
          ]}
        />
      </View>

      {/* Bottom Branding */}
      <View style={styles.bottomBranding}>
        <Text style={styles.bottomText}>
          © 2026 Mediate Healthcare Pvt. Ltd.
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  logoContainer: {
    width: "75%",
    alignItems: "center",
  },
  logo: {
    width: "100%",
    height: 100,
  },
  tagline: {
    fontSize: 13,
    fontWeight: "500",
    color: colors.textSecondary,
    marginTop: 12,
    letterSpacing: 0.2,
  },
  loadingBarContainer: {
    width: 180,
    height: 3,
    backgroundColor: "#E5E7EB",
    borderRadius: 2,
    marginTop: 32,
    overflow: "hidden",
  },
  loadingBar: {
    height: "100%",
    backgroundColor: colors.primary,
    borderRadius: 2,
  },
  bottomBranding: {
    position: "absolute",
    bottom: 40,
    alignItems: "center",
  },
  bottomText: {
    fontSize: 11,
    color: "#9CA3AF",
    fontWeight: "400",
  },
});
