// The mobile project has no Node typings; declare only what this test needs.
declare const require: (id: string) => any;

/** The product is MEDIATE360; the store and EAS identity deliberately keeps its original identifiers. */
const { expo } = require("../../../../app.json");

describe("product branding", () => {
  it("the app and its permission texts use MEDIATE360", () => {
    expect(expo.name).toBe("MEDIATE360");
    const texts = JSON.stringify(expo.plugins);
    expect(texts).toContain("MEDIATE360 uses your location");
    expect(texts).not.toMatch(/Mediate MR/i);
  });

  it("the Android package, iOS bundle id and Expo slug are unchanged", () => {
    expect(expo.android.package).toBe("com.mediatehealthcare.mrapp");
    expect(expo.ios.bundleIdentifier).toBe("com.mediatehealthcare.mrapp");
    expect(expo.slug).toBe("mediate-mr");
  });
});
