import { describe, expect, test } from "vitest";
import {
  builderArguments,
  withoutEmptySecrets,
  withoutSecrets,
} from "./builderArguments.ts";

const secrets = {
  CSC_LINK: "certificate",
  CSC_KEY_PASSWORD: "password",
  APPLE_API_KEY: "/key.p8",
  WIN_CSC_LINK: "certificate",
};
const emptySecrets = Object.fromEntries(
  Object.keys(secrets).map((name) => [name, ""]),
);

describe("withoutEmptySecrets", () => {
  test("only drops the secrets which are empty", () => {
    expect(
      withoutEmptySecrets({
        ...emptySecrets,
        APPLE_API_ISSUER: "issuer",
        CI: "",
        PATH: "/usr/bin",
      }),
    ).toEqual({ APPLE_API_ISSUER: "issuer", CI: "", PATH: "/usr/bin" });
  });
});

test("withoutSecrets drops them all", () => {
  expect(withoutSecrets({ ...secrets, PATH: "/usr/bin" })).toEqual({
    PATH: "/usr/bin",
  });
});

describe("builderArguments", () => {
  test.each(["darwin", "win32", "linux"])(
    "are the same on %s with empty and with absent secrets",
    (system) => {
      expect(
        builderArguments(system, withoutEmptySecrets(emptySecrets)),
      ).toEqual(builderArguments(system, {}));
    },
  );

  test.each(["darwin", "win32", "linux"])(
    "never publish nor hold a secret on %s",
    (system) => {
      const { args } = builderArguments(system, secrets);
      expect(args.join(" ")).toContain("--publish never");
      for (const secret of Object.values(secrets)) {
        expect(args.join(" ")).not.toContain(secret);
      }
    },
  );

  test("sign ad hoc without a certificate, and do not say it is signed", () => {
    const { args } = builderArguments("darwin", {});
    expect(args).toContain("-c.mac.identity=-");
    expect(args.join(" ")).not.toContain("macSigned");
  });

  test("sign, notarize and mark the app with one", () => {
    const { args } = builderArguments("darwin", secrets);
    expect(args).toContain("-c.mac.notarize=true");
    expect(args).toContain("-c.extraMetadata.macSigned=true");
    expect(args).not.toContain("-c.mac.identity=-");
  });

  test("refuse to sign for macOS without notarizing", () => {
    expect(() =>
      builderArguments("darwin", { CSC_LINK: "certificate" }),
    ).toThrow("APPLE_API_KEY");
  });

  test("package the arch asked for", () => {
    expect(builderArguments("darwin", {}).archs).toEqual(["arm64", "x64"]);
    expect(builderArguments("darwin", {}, "arm64").archs).toEqual(["arm64"]);
    expect(() => builderArguments("linux", {}, "arm64")).toThrow("not made");
  });

  test("refuse another system", () => {
    expect(() => builderArguments("freebsd", {})).toThrow("not made");
  });
});
