import React, { useEffect, useState } from "react";
import {
  Dimensions,
  Keyboard,
  KeyboardEvent,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors, radii, spacing } from "../../theme";

export interface KeyboardSafeSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  /** Sticky buttons row; always stays above the keyboard. */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Bottom sheet whose body scrolls and whose footer stays visible above the
 * on-screen keyboard. The keyboard height is tracked explicitly because
 * adjustResize does not apply inside a Modal on edge-to-edge Android.
 */
export function KeyboardSafeSheet({
  visible,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: KeyboardSafeSheetProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [overlayHeight, setOverlayHeight] = useState(0);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvt, (e: KeyboardEvent) => {
      // Distance from the keyboard's top edge to the bottom of the screen; this also
      // covers the navigation-bar area that `height` can leave out.
      const fromTop = Dimensions.get("screen").height - e.endCoordinates.screenY;
      setKeyboardHeight(Math.max(e.endCoordinates.height, fromTop));
    });
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // Some devices shrink the Modal window when the keyboard opens (adjustResize), others
  // leave it full height (edge-to-edge). Measure the overlay so we never count the
  // keyboard twice: if it already shrank, the keyboard is accounted for.
  const windowResized = overlayHeight > 0 && overlayHeight < windowHeight - 80;
  const keyboardPad = keyboardHeight > 0 && !windowResized ? keyboardHeight : 0;
  const availableHeight = overlayHeight > 0 ? overlayHeight : windowHeight;
  const bottomGap = keyboardHeight > 0 ? keyboardPad : insets.bottom;
  const maxSheetHeight = Math.max(240, availableHeight - keyboardPad - insets.top - 12);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay} onLayout={(e) => setOverlayHeight(e.nativeEvent.layout.height)}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { maxHeight: maxSheetHeight, marginBottom: keyboardPad, paddingBottom: keyboardHeight > 0 ? 8 : bottomGap }]}>
          <View style={styles.grabber} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text style={styles.title}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityLabel="Close"
            >
              <Feather name="x" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.bodyScroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>

          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15, 21, 56, 0.45)",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginTop: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerText: { flex: 1 },
  title: { fontSize: 18, fontWeight: "800", color: colors.textInk },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  bodyScroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    backgroundColor: colors.surface,
  },
});
