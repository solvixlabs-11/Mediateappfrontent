/**
 * Renders the dialogs queued through `AppAlert` (see ./appAlert.ts).
 * Mount exactly once near the root of the app.
 */
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors, fontFamilies, radii, spacing } from "../../theme/tokens";
import { AppAlertButton, AppAlertRequest, AppAlertType, useAppAlertStore } from "./appAlert";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface Variant {
  icon: IconName;
  /** Solid colour of the icon disc and primary button. */
  tone: string;
  /** Soft halo ring behind the disc. */
  halo: string;
}

const VARIANTS: Record<AppAlertType, Variant> = {
  success: { icon: "checkmark", tone: colors.success, halo: colors.successGreenPastel },
  error: { icon: "close", tone: colors.danger, halo: colors.dangerPastel },
  warning: { icon: "warning", tone: colors.warning, halo: colors.warningPastel },
  info: { icon: "information", tone: colors.brandBlue, halo: colors.bluePastel },
  confirm: { icon: "help", tone: colors.navy, halo: colors.bluePastel },
  danger: { icon: "alert", tone: colors.danger, halo: colors.dangerPastel },
};

// Trailing emoji in titles ("Submitted 🎉") duplicate the icon badge.
const TRAILING_EMOJI = /(\s*(?:🎉|🔒|✅|⚠️|❌|👍|🙂|✔️))+\s*$/;

const EXIT_MS = 150;

export const AppAlertHost: React.FC = () => {
  const current = useAppAlertStore((s) => s.queue[0]);
  const shift = useAppAlertStore((s) => s.shift);
  const registerHost = useAppAlertStore((s) => s.registerHost);

  const backdrop = useRef(new Animated.Value(0)).current;
  const card = useRef(new Animated.Value(0)).current;
  const iconPop = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  const [input, setInput] = useState("");

  useEffect(() => registerHost(), [registerHost]);

  // Enter animation whenever a new alert becomes current.
  useEffect(() => {
    if (!current) return;
    closing.current = false;
    setInput(current.defaultValue ?? "");
    card.setValue(0);
    iconPop.setValue(0);
    Animated.parallel([
      Animated.timing(backdrop, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.spring(card, { toValue: 1, friction: 7, tension: 90, useNativeDriver: true }),
      Animated.sequence([
        Animated.delay(90),
        Animated.spring(iconPop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      ]),
    ]).start();
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!current) return null;

  const close = (after?: () => void) => {
    if (closing.current) return;
    closing.current = true;
    const queueLeft = useAppAlertStore.getState().queue.length - 1;
    Animated.parallel([
      Animated.timing(card, { toValue: 0, duration: EXIT_MS, useNativeDriver: true }),
      ...(queueLeft > 0
        ? []
        : [Animated.timing(backdrop, { toValue: 0, duration: EXIT_MS, useNativeDriver: true })]),
    ]).start(() => {
      shift();
      after?.();
    });
  };

  const press = (btn: AppAlertButton) =>
    close(() => {
      void btn.onPress?.(current.kind === "prompt" ? input : undefined);
    });

  const cancelBtn = current.buttons.find((b) => b.style === "cancel");

  const dismiss = () => {
    if (cancelBtn) press(cancelBtn);
    else if (current.cancelable) close(current.onDismiss);
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Animated.View style={[styles.backdrop, { opacity: backdrop }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={current.cancelable ? dismiss : undefined}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </Animated.View>
        <View style={styles.center} pointerEvents="box-none">
          <AlertCard
            req={current}
            input={input}
            onInput={setInput}
            onPress={press}
            onClose={cancelBtn ? () => press(cancelBtn) : undefined}
            cardAnim={card}
            iconAnim={iconPop}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

interface CardProps {
  req: AppAlertRequest;
  input: string;
  onInput: (v: string) => void;
  onPress: (b: AppAlertButton) => void;
  onClose?: () => void;
  cardAnim: Animated.Value;
  iconAnim: Animated.Value;
}

const AlertCard: React.FC<CardProps> = ({ req, input, onInput, onPress, onClose, cardAnim, iconAnim }) => {
  const v = VARIANTS[req.type];
  const title = req.title.replace(TRAILING_EMOJI, "");
  const stacked = req.buttons.length > 2;
  // Native order puts cancel first; keep the primary action on the right / bottom.
  const ordered = stacked
    ? [...req.buttons.filter((b) => b.style !== "cancel"), ...req.buttons.filter((b) => b.style === "cancel")]
    : [...req.buttons.filter((b) => b.style === "cancel"), ...req.buttons.filter((b) => b.style !== "cancel")];

  return (
    <Animated.View
      accessibilityViewIsModal
      accessibilityRole="alert"
      style={[
        styles.card,
        {
          opacity: cardAnim,
          transform: [
            { scale: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
            { translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) },
          ],
        },
      ]}
    >
      {onClose ? (
        <Pressable
          onPress={onClose}
          hitSlop={12}
          style={({ pressed }) => [styles.closeBtn, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={18} color={colors.textFaint} />
        </Pressable>
      ) : null}

      <Animated.View
        style={[
          styles.halo,
          { backgroundColor: v.halo },
          {
            transform: [{ scale: iconAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }],
            opacity: iconAnim,
          },
        ]}
      >
        <View style={[styles.disc, { backgroundColor: v.tone, shadowColor: v.tone }]}>
          <Ionicons name={v.icon} size={34} color={colors.textLight} />
        </View>
      </Animated.View>

      {title ? <Text style={styles.title}>{title}</Text> : null}
      {req.message ? <Text style={styles.message}>{req.message}</Text> : null}

      {req.kind === "prompt" ? (
        <TextInput
          value={input}
          onChangeText={onInput}
          autoFocus
          secureTextEntry={req.secureTextEntry}
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          multiline={!req.secureTextEntry}
        />
      ) : null}

      <View style={[styles.actions, stacked ? styles.actionsStacked : styles.actionsRow]}>
        {ordered.map((b, i) => (
          <AlertButton
            key={`${b.text ?? "btn"}-${i}`}
            button={b}
            tone={b.style === "destructive" ? colors.danger : v.tone}
            outline={
              b.style === "cancel" ||
              (!stacked && b.style !== "destructive" && i < ordered.length - 1)
            }
            flex={!stacked}
            onPress={() => onPress(b)}
          />
        ))}
      </View>
    </Animated.View>
  );
};

const AlertButton: React.FC<{
  button: AppAlertButton;
  tone: string;
  outline: boolean;
  flex: boolean;
  onPress: () => void;
}> = ({ button, tone, outline, flex, onPress }) => {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={button.text ?? "OK"}
      style={({ pressed }) => [
        styles.btn,
        flex && styles.btnFlex,
        outline
          ? styles.btnOutline
          : [styles.btnSolid, { backgroundColor: tone, shadowColor: tone }],
        pressed && styles.pressed,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.btnText, { color: outline ? colors.textInk : colors.textLight }]}
      >
        {button.text ?? "OK"}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.backdrop },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xxl },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radii.cardLg,
    paddingTop: spacing.xxxl,
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.xxl,
    alignItems: "center",
    shadowColor: colors.primaryDark,
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.22,
    shadowRadius: 32,
    elevation: 18,
  },
  closeBtn: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    width: 32,
    height: 32,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.inputBackground,
  },
  halo: {
    width: 92,
    height: 92,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xl,
  },
  disc: {
    width: 64,
    height: 64,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  title: {
    fontFamily: fontFamilies.extraBold,
    fontSize: 20,
    lineHeight: 26,
    color: colors.textInk,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  message: {
    fontFamily: fontFamilies.medium,
    fontSize: 14.5,
    lineHeight: 21,
    color: colors.textMuted,
    textAlign: "center",
  },
  input: {
    alignSelf: "stretch",
    marginTop: spacing.lg,
    minHeight: 48,
    maxHeight: 120,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBackground,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    color: colors.textInk,
    textAlignVertical: "top",
  },
  actions: { alignSelf: "stretch", marginTop: spacing.xxl, gap: spacing.md },
  actionsRow: { flexDirection: "row" },
  actionsStacked: { flexDirection: "column" },
  btn: {
    minHeight: 50,
    borderRadius: radii.full,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  btnFlex: { flex: 1 },
  btnSolid: {
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 4,
  },
  btnOutline: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  btnText: { fontFamily: fontFamilies.bold, fontSize: 15.5, letterSpacing: 0.2 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
});
