import type { MergeBy } from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";

/** the params come from the websocket: their type is not checked */
export function requireMergeByOrNull(
  value: unknown,
): asserts value is MergeBy | null {
  if (value !== null && value !== "reviewflow" && value !== "self") {
    throw new ResourcesServerError("BAD_REQUEST", "Unknown merge setting");
  }
}
