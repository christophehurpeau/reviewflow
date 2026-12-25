import type { AccountInfo } from "./AccountInfo.ts";

/**
 * A reviewer asked by name whose request is pending. The date is when
 * reviewflow received the request: github does not return it, so it is absent
 * on a request reviewflow did not see being made.
 */
export interface ReviewerRequest extends AccountInfo {
  requestedAt?: Date;
  /**
   * Reviewflow made this request itself: it may withdraw it once the request
   * is no longer needed. Never set on a request a person made, or made again.
   */
  isRequestedByThisBot?: true;
}
