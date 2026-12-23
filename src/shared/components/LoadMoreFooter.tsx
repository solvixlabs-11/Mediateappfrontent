import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity } from "react-native";
import { colors, radii, spacing } from "../../theme";

/** "Load more" button under a paged list (P1-10). Renders nothing when there is nothing more to load. */
export function LoadMoreFooter({
  visible,
  loading,
  onPress,
}: {
  visible: boolean;
  loading: boolean;
  onPress: () => void;
}): React.ReactElement | null {
  if (!visible) return null;
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel="Load more"
    >
      {loading ? <ActivityIndicator size="small" color={colors.brandBlue} /> : <Text style={styles.text}>Load more</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    alignSelf: "center",
    marginVertical: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: 140,
    alignItems: "center",
  },
  text: { color: colors.brandBlue, fontWeight: "600" },
});
