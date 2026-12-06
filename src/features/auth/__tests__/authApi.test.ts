import { apiClient } from "../../../api/client";
import { authApi } from "../api/authApi";

jest.mock("../../../api/client", () => ({
  apiClient: { post: jest.fn(), get: jest.fn() },
}));

describe("authApi: one sign-in for every role", () => {
  beforeEach(() => jest.clearAllMocks());

  it("posts Registration Code + mobile (and the device) to /auth/login only", async () => {
    (apiClient.post as jest.Mock).mockResolvedValue({ data: { access_token: "a" } });
    const device = { device_id: "device-12345678", platform: "android" };
    await authApi.login({ reg_code: "MED01", mobile: "9861166734", device });

    expect(apiClient.post).toHaveBeenCalledTimes(1);
    const [url, body] = (apiClient.post as jest.Mock).mock.calls[0];
    expect(url).toBe("/api/v1/auth/login");
    expect(body).toEqual({ reg_code: "MED01", mobile: "9861166734", device });
    expect(body).not.toHaveProperty("email");
    expect(body).not.toHaveProperty("password");
  });

  it("has no email/password or password-change calls left", () => {
    expect(Object.keys(authApi).sort()).toEqual(
      ["getConfig", "getMe", "login", "logout", "logoutAll"].sort(),
    );
  });
});
