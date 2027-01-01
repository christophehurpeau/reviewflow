import { useState } from "react";

interface OpenedDialog<Subject> {
  /** as it was when asked, whatever becomes of its row */
  subject: Subject;
  visible: boolean;
  /** one per opening: give it as `key`, for the dialog to start anew */
  openedCount: number;
}

export interface SubjectDialog<Subject> {
  /** null before the first opening; kept on close, for the dialog to fade out */
  opened: OpenedDialog<Subject> | null;
  open: (subject: Subject) => void;
  close: () => void;
}

/**
 * A dialog about one row of a live list: rendered above the lists, it outlives
 * its row.
 */
export const useSubjectDialog = <Subject>(): SubjectDialog<Subject> => {
  const [opened, setOpened] = useState<OpenedDialog<Subject> | null>(null);

  return {
    opened,
    open: (subject) => {
      setOpened((current) => ({
        subject,
        visible: true,
        openedCount: (current?.openedCount ?? 0) + 1,
      }));
    },
    close: () => {
      setOpened((current) => current && { ...current, visible: false });
    },
  };
};
