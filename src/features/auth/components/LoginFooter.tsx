import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors, typography } from "../../../theme";

/** Small footer under the sign-in sheet. */
export const LoginFooter: React.FC = () => (
  <View style={styles.footer}>
    <Text style={styles.text}>Secure sign-in · Mediate Healthcare</Text>
  </View>
);

const styles = StyleSheet.create({
  footer: {
    flexGrow: 1,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingVertical: 20,
  },
  text: { ...typography.caption, color: colors.textFaint, fontSize: 11 },
});
