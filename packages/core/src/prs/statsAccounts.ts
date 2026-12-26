import type { MongoStores } from "../mongo.ts";
import type { MeasureDelay } from "../workingDays/workingTime.ts";
import {
  createWorkingTimeMeasure,
  measureElapsedTime,
} from "../workingDays/workingTime.ts";

/** what the stats take from the options of an account */
export interface StatsAccount {
  accountId: number;
  publicHolidays?: string;
  botUserIds: number[];
}

/** one per account asked, in that order, whether or not it stored options */
export const readStatsAccounts = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountIds: readonly number[],
): Promise<StatsAccount[]> => {
  const documents = await mongoStores.accountOptions.findAll({
    _id: { $in: [...accountIds] },
  });
  return accountIds.map((accountId) => {
    const options = documents.find(({ _id }) => _id === accountId)?.options;
    return {
      accountId,
      ...(options?.publicHolidays
        ? { publicHolidays: options.publicHolidays }
        : {}),
      botUserIds: options?.botUsers.map(({ id }) => id) ?? [],
    };
  });
};

export type MeasureAccountDelay = (
  accountId: number,
  ...delay: Parameters<MeasureDelay>
) => number;

export interface AccountDelaysOptions {
  accounts: readonly StatsAccount[];
  workingDaysOnly: boolean;
  from: Date;
  to: Date;
}

/** each account has its own days off */
export const createAccountDelayMeasure = ({
  accounts,
  workingDaysOnly,
  from,
  to,
}: AccountDelaysOptions): MeasureAccountDelay => {
  if (!workingDaysOnly) {
    return (accountId, start, end) => measureElapsedTime(start, end);
  }
  const measures = new Map(
    accounts.map(({ accountId, publicHolidays }) => [
      accountId,
      createWorkingTimeMeasure({ publicHolidays, from, to }),
    ]),
  );
  return (accountId, start, end) =>
    (measures.get(accountId) ?? measureElapsedTime)(start, end);
};
