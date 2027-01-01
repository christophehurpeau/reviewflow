import { View } from "alouette";
import type { EditableFileProps } from "alouette-editor";
import { EditableFile } from "alouette-editor";
import type { ComponentRef, ReactNode } from "react";
import { useRef } from "react";
import { useUnsavedEdit } from "../services/useUnsavedEdit.ts";

/** the buttons `EditableFile` shows only while its draft is unsaved */
const revert = "Revert";
const discardEdits = "Discard my edits";

/**
 * `EditableFile`, asking before the page goes while its edits are unsaved.
 * It tells nothing of its draft, so this reads the buttons it offers.
 */
export function GuardedEditableFile(
  props: Omit<EditableFileProps, "labels">,
): ReactNode {
  const ref = useRef<ComponentRef<typeof View>>(null);

  useUnsavedEdit(() => {
    // a DOM element on web, where alone a page can be closed
    const element = ref.current as unknown as Partial<ParentNode> | null;
    return [
      ...(element?.querySelectorAll?.('button, [role="button"]') ?? []),
    ].some(
      ({ textContent }) =>
        textContent === revert || textContent === discardEdits,
    );
  });

  return (
    <View
      ref={ref}
      className={props.fill === true ? "min-h-0 flex-1" : undefined}
    >
      <EditableFile {...props} labels={{ revert, discardEdits }} />
    </View>
  );
}
