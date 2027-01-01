import { describe, expect, test } from "vitest";
import {
  isInAppImage,
  parseEnvironment,
  withoutAppImage,
} from "./environment.ts";

const marker = "__reviewflow_environment__";

describe("parseEnvironment", () => {
  test("reads what is between the markers, whatever the shell prints", () => {
    expect(
      parseEnvironment(
        `Welcome!\n${marker}PATH=/opt/homebrew/bin:/usr/bin\0EMPTY=\0OPTIONS=a=b\0TEXT=two\nlines\0${marker}bye`,
      ),
    ).toEqual({
      PATH: "/opt/homebrew/bin:/usr/bin",
      EMPTY: "",
      OPTIONS: "a=b",
      TEXT: "two\nlines",
    });
  });

  test.each(["", "command not found", `${marker}PATH=/usr/b`])(
    "is null for %j",
    (output) => {
      expect(parseEnvironment(output)).toBeNull();
    },
  );
});

describe("isInAppImage", () => {
  const environment = {
    APPIMAGE: "/home/me/reviewflow.AppImage",
    APPDIR: "/tmp/.mount_reviewX",
  };

  test.each([
    ["/tmp/.mount_reviewX/reviewflow", true],
    ["/opt/reviewflow/reviewflow", false],
    ["/tmp/.mount_reviewX2/reviewflow", false],
  ])("of %s is %s", (executable, expected) => {
    expect(isInAppImage(environment, executable)).toBe(expected);
  });

  test("is false without an AppImage", () => {
    expect(isInAppImage({}, "/opt/reviewflow/reviewflow")).toBe(false);
  });
});

describe("withoutAppImage", () => {
  test("leaves the environment of another package as it is", () => {
    const environment = { PATH: "/usr/bin", LD_LIBRARY_PATH: "" };
    expect(withoutAppImage(environment)).toBe(environment);
  });

  test("removes the directory of the AppImage, and the lists left empty", () => {
    expect(
      withoutAppImage({
        APPDIR: "/tmp/.mount_reviewX",
        APPIMAGE: "/home/me/reviewflow.AppImage",
        PATH: "/tmp/.mount_reviewX:/tmp/.mount_reviewX/usr/sbin:/usr/bin:/tmp/.mount_reviewX2/bin",
        LD_LIBRARY_PATH: "/tmp/.mount_reviewX/usr/lib",
        XDG_DATA_DIRS: "/tmp/.mount_reviewX/usr/share/::/usr/share/",
        HOME: "/home/me",
      }),
    ).toEqual({
      PATH: "/usr/bin:/tmp/.mount_reviewX2/bin",
      XDG_DATA_DIRS: "/usr/share/",
      HOME: "/home/me",
    });
  });
});
