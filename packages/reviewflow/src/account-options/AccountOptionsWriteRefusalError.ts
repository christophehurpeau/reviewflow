export type AccountOptionsWriteRefusalStatus = 400 | 404 | 409;

/**
 * A write of the options refused for a reason the owner can act on: the
 * internal api answers it with `status` and the message as `{ error }`.
 * `409`: the sync repository's state refuses it (a divergence, a disabled
 * sync, a commit GitHub refused).
 */
export class AccountOptionsWriteRefusalError extends Error {
  readonly status: AccountOptionsWriteRefusalStatus;

  constructor(status: AccountOptionsWriteRefusalStatus, message: string) {
    super(message);
    this.name = "AccountOptionsWriteRefusalError";
    this.status = status;
  }
}
