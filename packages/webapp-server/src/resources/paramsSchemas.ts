import { z } from "zod";

/** an account, a repository or a team, by its GitHub id */
export const githubIdSchema = z.int();

/** `null` is back to not chosen */
export const mergeBySchema = z.enum(["reviewflow", "self"]).nullable();

/**
 * An object left as sent, unknown keys included: the handler parses it itself,
 * with refusals written for the user.
 */
export const parsedByHandler = <Value extends object>() =>
  z.custom<Value>(
    (value) =>
      typeof value === "object" && value !== null && !Array.isArray(value),
    "Invalid input: expected object",
  );
