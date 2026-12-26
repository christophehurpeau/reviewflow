import type { PrStatsAccount, StatsCalendar } from "@reviewflow/modules";
import { Text } from "alouette";
import type { ReactNode } from "react";

interface StatsCalendarNoteProps {
  /** `undefined`: every account of the user */
  account: PrStatsAccount | undefined;
  /** `undefined`: not read yet */
  calendars: readonly StatsCalendar[] | undefined;
}

/** Which days the delays leave out: they mean nothing without it. */
export function StatsCalendarNote({
  account,
  calendars,
}: StatsCalendarNoteProps): ReactNode {
  if (!calendars) return null;

  const text = ((): string => {
    if (!account) {
      return "Weekends, and the public holidays each account chose, are left out.";
    }
    const publicHolidaysOf = calendars.find(
      ({ accountId }) => accountId === account.id,
    )?.publicHolidaysOf;
    if (publicHolidaysOf) {
      return `Weekends and public holidays are left out: ${publicHolidaysOf}.`;
    }
    return account.isOrg
      ? `Weekends are left out. An owner of ${account.login} can add public holidays in its options.`
      : "Weekends are left out. You can add public holidays in the options of your account.";
  })();

  return <Text className="text-sm text-muted">{text}</Text>;
}
