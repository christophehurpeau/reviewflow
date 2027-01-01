import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import { EditableFile } from "alouette-editor";
import type { ReactNode } from "react";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { useUnsavedEdit } from "../services/useUnsavedEdit.ts";

function Example(): ReactNode {
  const [source, setSource] = useState("{}\n");
  const [dirty, setDirty] = useState(false);
  useUnsavedEdit(() => dirty);
  return (
    <View className="bg-screen p-l">
      <EditableFile
        language="json"
        aria-label="config.json"
        path="~/.reviewflow-app/config.json"
        source={source}
        errorToMessage={String}
        expectedSaveDurationMs={100}
        onDirtyChange={setDirty}
        onSave={(next) => {
          setSource(next);
          return Promise.resolve({
            status: "saved",
            source: next,
            warnings: [],
          });
        }}
      />
    </View>
  );
}

const meta = {
  component: EditableFile,
  parameters: {
    componentSubtitle:
      "A file edit asks before the page goes while unsaved (useUnsavedEdit)",
  },
  render: () => <Example />,
} satisfies Meta<typeof EditableFile>;

export default meta;

export const PreviewStory: StoryObj<typeof EditableFile> = {
  name: "Unsaved file edit Preview",
};

/** as the browser asks a page about to be closed or reloaded */
const asks = (): boolean =>
  !globalThis.dispatchEvent(new Event("beforeunload", { cancelable: true }));

const type = async (text: string): Promise<void> => {
  await userEvent.click(
    await screen.findByRole("textbox", { name: "config.json" }),
  );
  await userEvent.keyboard(text);
};

export const AsksWhileUnsavedStory: StoryObj<typeof EditableFile> = {
  name: "Unsaved file edit Asks while unsaved",
  play: async () => {
    await screen.findByRole("textbox", { name: "config.json" });
    await expect(asks()).toBe(false);

    await type("1");
    await waitFor(() => expect(asks()).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Revert" }));
    await waitFor(() => expect(asks()).toBe(false));

    await type("2");
    await waitFor(() => expect(asks()).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(asks()).toBe(false));
  },
};
