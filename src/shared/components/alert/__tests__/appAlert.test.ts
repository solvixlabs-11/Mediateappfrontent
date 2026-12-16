import { Alert } from "react-native";
import { AppAlert, inferAlertType, useAppAlertStore } from "../appAlert";

jest.mock("react-native", () => ({ Alert: { alert: jest.fn(), prompt: jest.fn() } }));

const nativeAlert = Alert.alert as unknown as jest.Mock;
const ok = [{ text: "OK" }];

describe("inferAlertType", () => {
  it.each([
    ["Chemist Visit Submitted 🎉", "success"],
    ["Success", "success"],
    ["Punch In Successful", "success"],
    ["Request sent", "success"],
    ["Error", "error"],
    ["Punch Out Failed", "error"],
    ["Could not save decision", "error"],
    ["Cannot open maps", "error"],
    ["Not saved", "error"],
    ["Doctor Required", "warning"],
    ["Invalid Mobile Number", "warning"],
    ["Location unavailable", "warning"],
    ["Attendance Punch-In Required 🔒", "warning"],
    ["Photo not uploaded", "warning"],
    ["Cancelled", "info"],
  ])("%s -> %s", (title, expected) => {
    expect(inferAlertType(title, ok)).toBe(expected);
  });

  it("treats multi-button alerts as confirmations and destructive ones as danger", () => {
    expect(inferAlertType("Sign Out", [{ text: "Cancel", style: "cancel" }, { text: "Sign Out" }])).toBe("confirm");
    expect(
      inferAlertType("Discard this visit?", [{ text: "Keep", style: "cancel" }, { text: "Discard", style: "destructive" }]),
    ).toBe("danger");
  });
});

describe("AppAlert", () => {
  beforeEach(() => {
    nativeAlert.mockClear();
    useAppAlertStore.setState({ hostCount: 0, queue: [] });
  });

  it("falls back to the native Alert with identical arguments when no host is mounted", () => {
    AppAlert.alert("Error", "Something went wrong");
    expect(nativeAlert).toHaveBeenCalledWith("Error", "Something went wrong");
    expect(useAppAlertStore.getState().queue).toHaveLength(0);
  });

  it("queues alerts for the host, defaulting to a single OK button", () => {
    const unregister = useAppAlertStore.getState().registerHost();
    AppAlert.alert("Success", "Saved");
    AppAlert.alert("Warning", "Careful", undefined, { type: "warning", cancelable: true });
    const [first, second] = useAppAlertStore.getState().queue;
    expect(nativeAlert).not.toHaveBeenCalled();
    expect(first).toMatchObject({ type: "success", title: "Success", message: "Saved", buttons: [{ text: "OK" }] });
    expect(second).toMatchObject({ type: "warning", cancelable: true });
    unregister();
  });

  it("prompt wires the callback to the OK button with the typed value", () => {
    const unregister = useAppAlertStore.getState().registerHost();
    const cb = jest.fn();
    AppAlert.prompt("Request area change", "Why?", cb);
    const req = useAppAlertStore.getState().queue[0];
    expect(req.kind).toBe("prompt");
    req.buttons[1].onPress?.("Doctor meeting");
    expect(cb).toHaveBeenCalledWith("Doctor meeting");
    unregister();
  });
});
