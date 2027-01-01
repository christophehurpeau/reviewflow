import { expect, test } from "vitest";
import { describeLogged } from "./logText.ts";

test("writes an error with its code and its cause", () => {
  const text = describeLogged([
    "It failed",
    Object.assign(new Error("outer", { cause: new Error("inner") }), {
      code: "ENOENT",
    }),
  ]);
  expect(text).toMatch(/^It failed Error: outer\n/);
  expect(text).toContain("code: ENOENT");
  expect(text).toContain("caused by Error: inner");
});

test("writes nothing else an error carries", () => {
  const secret = "GH_TOKEN=secret";
  const text = describeLogged([
    Object.assign(
      new Error("outer", {
        cause: Object.assign(new Error("inner"), { stderr: secret }),
      }),
      { stdout: secret, headers: { authorization: secret }, code: { secret } },
    ),
  ]);
  expect(text).not.toContain("secret");
});

test("writes other values as they are", () => {
  expect(describeLogged(["port", 7450, { a: 1 }])).toBe("port 7450 { a: 1 }");
});
