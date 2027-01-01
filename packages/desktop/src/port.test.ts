import { describe, expect, test, vi } from "vitest";
import type { ListenAnswer, PortChoice } from "./port.ts";
import { findPort, readPort } from "./port.ts";

const taken: ListenAnswer = { code: "EADDRINUSE", message: "in use" };

const setUp = (
  listen: (port: number) => ListenAnswer,
  choices: PortChoice[] = [],
) => {
  const ask = vi.fn(() => Promise.resolve(choices.shift() ?? "quit"));
  const wait = vi.fn(() => Promise.resolve());
  return {
    ask,
    wait,
    found: findPort({
      ports: [7450, 7451],
      listen: (port) => Promise.resolve(listen(port)),
      ask,
      wait,
    }),
  };
};

describe("findPort", () => {
  test("takes the port without a question", async () => {
    const { found, ask, wait } = setUp((port) => ({ url: `on ${port}` }));
    expect(await found).toBe("on 7450");
    expect(ask).not.toHaveBeenCalled();
    expect(wait).not.toHaveBeenCalled();
  });

  test("waits for a port being left", async () => {
    const answers = [taken, taken];
    const { found, ask } = setUp(
      (port) => answers.shift() ?? { url: `on ${port}` },
    );
    expect(await found).toBe("on 7450");
    expect(ask).not.toHaveBeenCalled();
  });

  test("asks after 3 seconds, and only uses the other port when told to", async () => {
    const { found, ask, wait } = setUp(
      (port) => (port === 7450 ? taken : { url: `on ${port}` }),
      ["retry", "other"],
    );
    expect(await found).toBe("on 7451");
    expect(ask.mock.calls).toEqual([
      [7450, 7451],
      [7450, 7451],
    ]);
    expect(wait).toHaveBeenCalledTimes(24);
  });

  test("offers the first port again when both are taken", async () => {
    const { found, ask } = setUp(() => taken, ["other", "quit"]);
    expect(await found).toBeNull();
    expect(ask.mock.calls).toEqual([
      [7450, 7451],
      [7451, 7450],
    ]);
  });

  test("asks for a port Windows reserves", async () => {
    const { found, ask } = setUp(() => ({ code: "EACCES", message: "no" }));
    expect(await found).toBeNull();
    expect(ask).toHaveBeenCalledOnce();
  });

  test("fails at once for another reason", async () => {
    const { found, ask, wait } = setUp(() => ({
      code: null,
      message: "no page",
    }));
    await expect(found).rejects.toThrow("no page");
    expect(ask).not.toHaveBeenCalled();
    expect(wait).not.toHaveBeenCalled();
  });
});

describe("readPort", () => {
  test.each([
    [undefined, 7450],
    ["", 7450],
    ["8000", 8000],
  ])("reads %j as %s", (value, expected) => {
    expect(readPort(value, 7450)).toBe(expected);
  });

  test.each(["0", "65535", "80.5", "abc"])("refuses %s", (value) => {
    expect(() => readPort(value, 7450)).toThrow("is not a port");
  });
});
