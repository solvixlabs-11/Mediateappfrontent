import { arrayBufferToBase64 } from "../base64";

const bytes = (s: string) => Uint8Array.from(s.split("").map((c) => c.charCodeAt(0))).buffer;

describe("arrayBufferToBase64", () => {
  it("matches the RFC 4648 test vectors for every padding length", () => {
    const vectors: Record<string, string> = {
      "": "",
      f: "Zg==",
      fo: "Zm8=",
      foo: "Zm9v",
      foob: "Zm9vYg==",
      fooba: "Zm9vYmE=",
      foobar: "Zm9vYmFy",
    };
    for (const [input, expected] of Object.entries(vectors)) {
      expect(arrayBufferToBase64(bytes(input))).toBe(expected);
    }
  });

  it("encodes non-text bytes (zip/xlsx header)", () => {
    expect(arrayBufferToBase64(Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0xff]).buffer)).toBe("UEsDBP8=");
  });
});
