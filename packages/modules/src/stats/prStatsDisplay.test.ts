import { describe, expect, it } from "vitest";
import {
  defaultPrStatsDisplay,
  formatPrStatsTotalLabel,
  getPrStatsGroupView,
  getPrStatsShownOutcomes,
  getPrStatsViewGroup,
  parsePrStatsDisplay,
  selectPrOutcomes,
  toPrStatsDisplayParams,
} from "./prStatsDisplay.ts";
import type { PrStatsDisplay } from "./prStatsDisplay.ts";

describe("parsePrStatsDisplay", () => {
  it("defaults to the merged view, every outcome kept for the opened one", () => {
    expect(parsePrStatsDisplay({})).toEqual(defaultPrStatsDisplay);
    expect(defaultPrStatsDisplay).toEqual({
      view: "merged",
      outcomes: ["merged", "closed", "open"],
    });
  });

  it("reads the view and the outcomes", () => {
    expect(
      parsePrStatsDisplay({ view: "opened", outcome: ["merged", "open"] }),
    ).toEqual({ view: "opened", outcomes: ["merged", "open"] });
    expect(parsePrStatsDisplay({ view: "opened", outcome: "closed" })).toEqual({
      view: "opened",
      outcomes: ["closed"],
    });
  });

  it.each(["cycle", "waiting", "load", "results"] as const)(
    "reads the %s view",
    (view) => {
      expect(parsePrStatsDisplay({ view }).view).toBe(view);
    },
  );

  it("puts the outcomes in the order a bar stacks them, each once", () => {
    expect(
      parsePrStatsDisplay({ outcome: ["open", "merged", "open"] }).outcomes,
    ).toEqual(["merged", "open"]);
  });

  it("reads no outcome as a choice", () => {
    expect(parsePrStatsDisplay({ outcome: "none" }).outcomes).toEqual([]);
  });

  it("falls back to the default for a value it does not know", () => {
    expect(
      parsePrStatsDisplay({ view: "closed", outcome: ["reverted", ""] }),
    ).toEqual(defaultPrStatsDisplay);
  });

  it("keeps the outcomes it knows beside one it does not, or beside none", () => {
    expect(
      parsePrStatsDisplay({ outcome: ["reverted", "closed"] }).outcomes,
    ).toEqual(["closed"]);
    expect(
      parsePrStatsDisplay({ outcome: ["none", "closed"] }).outcomes,
    ).toEqual(["closed"]);
  });

  it("takes the first value of a view written twice", () => {
    expect(parsePrStatsDisplay({ view: ["opened", "merged"] }).view).toBe(
      "opened",
    );
  });
});

describe("toPrStatsDisplayParams", () => {
  it("unsets every default", () => {
    expect(toPrStatsDisplayParams(defaultPrStatsDisplay)).toEqual({
      view: undefined,
      outcome: undefined,
    });
  });

  it("writes what parsePrStatsDisplay reads back", () => {
    const displays: PrStatsDisplay[] = [
      defaultPrStatsDisplay,
      { view: "opened", outcomes: ["merged", "closed", "open"] },
      { view: "opened", outcomes: ["merged", "open"] },
      { view: "opened", outcomes: ["open"] },
      { view: "opened", outcomes: [] },
      { view: "merged", outcomes: ["closed"] },
      { view: "cycle", outcomes: ["merged", "open"] },
    ];
    for (const display of displays) {
      expect(parsePrStatsDisplay(toPrStatsDisplayParams(display))).toEqual(
        display,
      );
    }
  });

  it("writes no outcome as a value of its own", () => {
    expect(
      toPrStatsDisplayParams({ view: "opened", outcomes: [] }).outcome,
    ).toBe("none");
  });
});

describe("the groups of views", () => {
  it("puts every view in one group", () => {
    expect(getPrStatsViewGroup("opened")).toBe("volume");
    expect(getPrStatsViewGroup("waiting")).toBe("delays");
    expect(getPrStatsViewGroup("results")).toBe("reviews");
  });

  it("opens a group on its first view", () => {
    expect(getPrStatsGroupView("volume")).toBe("merged");
    expect(getPrStatsGroupView("delays")).toBe("cycle");
    expect(getPrStatsGroupView("reviews")).toBe("load");
    expect(getPrStatsGroupView("gone")).toBe("merged");
  });
});

describe("selectPrOutcomes", () => {
  it("keeps the outcomes among the values, in the order a bar stacks them", () => {
    expect(selectPrOutcomes(["open", "anything", "merged"])).toEqual([
      "merged",
      "open",
    ]);
    expect(selectPrOutcomes([])).toEqual([]);
  });
});

describe("getPrStatsShownOutcomes", () => {
  it("only has merged pull requests in the merged view, whatever the outcomes", () => {
    expect(
      getPrStatsShownOutcomes({ view: "merged", outcomes: ["open"] }),
    ).toEqual(["merged"]);
  });

  it("has the outcomes selected in the opened view", () => {
    expect(
      getPrStatsShownOutcomes({ view: "opened", outcomes: ["closed", "open"] }),
    ).toEqual(["closed", "open"]);
    expect(getPrStatsShownOutcomes({ view: "opened", outcomes: [] })).toEqual(
      [],
    );
  });
});

describe("formatPrStatsTotalLabel", () => {
  it("names what the merged view counts", () => {
    expect(
      formatPrStatsTotalLabel({ view: "merged", outcomes: ["closed"] }),
    ).toBe("pull requests merged");
  });

  it("names what the opened view counts with every outcome", () => {
    expect(
      formatPrStatsTotalLabel({
        view: "opened",
        outcomes: ["merged", "closed", "open"],
      }),
    ).toBe("pull requests opened");
  });

  it("says which outcomes the total is left with", () => {
    expect(
      formatPrStatsTotalLabel({ view: "opened", outcomes: ["merged"] }),
    ).toBe("pull requests opened, merged");
    expect(
      formatPrStatsTotalLabel({ view: "opened", outcomes: ["closed", "open"] }),
    ).toBe("pull requests opened, closed or still open");
  });
});
