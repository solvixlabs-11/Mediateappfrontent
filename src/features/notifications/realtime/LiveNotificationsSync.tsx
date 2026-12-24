import { useEffect } from "react";
import { AppState } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { API_BASE_URL } from "../../../api/client";
import { secureStorage } from "../../../shared/services/secureStore";
import { notificationsApi } from "../api/notificationsApi";
import { reconnectLiveNotifications, startLiveNotifications, stopLiveNotifications } from "./liveNotifications";
import { liveUpdatesUrl } from "./notificationSocket";

/**
 * Live notification updates while the app is signed in and on screen. In the background the connection is closed
 * (no battery use); coming back reconnects, and a new connection starts with a full refresh. Renders nothing.
 */
export function LiveNotificationsSync(): null {
  useEffect(() => {
    const start = () =>
      startLiveNotifications({
        url: liveUpdatesUrl(API_BASE_URL),
        getToken: () => secureStorage.getAccessToken(),
        recover: () => notificationsApi.getSummary(),
      });
    if (AppState.currentState !== "background") start();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") start();
      else if (state === "background") stopLiveNotifications(); // "inactive" (iOS) is only a passing overlay
    });

    let wasOffline = false;
    const stopNetInfo = NetInfo.addEventListener(({ isConnected }) => {
      if (isConnected === false) wasOffline = true;
      else if (isConnected && wasOffline) {
        wasOffline = false;
        reconnectLiveNotifications();
      }
    });

    return () => {
      appState.remove();
      stopNetInfo();
      stopLiveNotifications();
    };
  }, []);
  return null;
}
