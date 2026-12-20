import type {
  MongoStores,
  PrBucketContext,
  ReviewflowPr,
} from "@reviewflow/core";
import { createToPrDetail, readPrAccountsOptions } from "@reviewflow/core";
import type { PrDetail } from "@reviewflow/modules";

/**
 * The converter of the reader's accounts, with their options read once: an
 * option changed later applies from the next read.
 */
export const createReaderToPrDetail = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  reader: PrBucketContext,
): Promise<(pr: ReviewflowPr) => PrDetail> =>
  createToPrDetail(
    reader,
    await readPrAccountsOptions(
      mongoStores,
      reader.accounts.map(({ accountId }) => accountId),
    ),
  );
