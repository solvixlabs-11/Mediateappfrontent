import { useCallback, useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, KeyboardEvent, LayoutChangeEvent, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Bottom padding that keeps a full screen's content above the on-screen keyboard.
 *
 * Put `onLayout` on the screen's flex:1 container and apply `inset` as its paddingBottom.
 * Some devices already shrink the window when the keyboard opens; the container's measured
 * height tells us, so the keyboard is never counted twice.
 */
export function useKeyboardInset() {
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [height, setHeight] = useState(0);
  const tallest = useRef(0);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvt, (e: KeyboardEvent) => {
      const fromTop = Dimensions.get("screen").height - e.endCoordinates.screenY;
      setKeyboardHeight(Math.max(e.endCoordinates.height, fromTop));
    });
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const h = e.nativeEvent.layout.height;
      if (keyboardHeight === 0) tallest.current = Math.max(tallest.current, h);
      setHeight(h);
    },
    [keyboardHeight]
  );

  const resizedBySystem = tallest.current > 0 && height < tallest.current - 80;
  const inset =
    keyboardHeight > 0 && !resizedBySystem ? Math.max(0, keyboardHeight - insets.bottom) : 0;

  return { inset, onLayout };
}
