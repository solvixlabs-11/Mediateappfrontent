import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, typography } from "../../../theme";

/** Footer under the sign-in card. */
export const LoginFooter: React.FC = () => (
  <View style={styles.footer}>
    <Feather name="shield" size={12} color={colors.textFaint} />
    <Text style={styles.text}>Secure sign-in · Mediate Healthcare</Text>
  </View>
);

const styles = StyleSheet.create({
  footer: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    paddingTop: 24,
    paddingBottom: 20,
  },
  text: { ...typography.caption, color: colors.textFaint, fontSize: 11, marginLeft: 6 },
});
