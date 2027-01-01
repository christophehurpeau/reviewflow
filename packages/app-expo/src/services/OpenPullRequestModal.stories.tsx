import type { Meta, StoryObj } from "@storybook/react-native";
import { Button, Text, View } from "alouette";
import { useState } from "react";
import type { ReactNode } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { OpenPullRequestModal } from "./OpenPullRequestModal.tsx";

function Case({ startOpen }: { startOpen: boolean }): ReactNode {
  const [open, setOpen] = useState(startOpen);
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <View className="gap-m bg-screen p-l">
      <View className="flex-row">
        <Button
          text="Open a pull request"
          onPress={() => {
            setOpen(true);
          }}
        />
      </View>
      {opened === null ? null : <Text>Opened {opened}</Text>}
      <OpenPullRequestModal
        visible={open}
        onClose={() => {
          setOpen(false);
        }}
        onOpen={(ref) => {
          setOpened(`${ref.ownerRepo}#${String(ref.number)}`);
          setOpen(false);
        }}
      />
    </View>
  );
}

const meta = {
  component: OpenPullRequestModal,
  parameters: {
    componentSubtitle:
      "Asks for a pull request: a GitHub url, owner/repo#n or owner/repo/n",
  },
} satisfies Meta<typeof OpenPullRequestModal>;

export default meta;

export const ClosedStory: StoryObj<typeof OpenPullRequestModal> = {
  name: "OpenPullRequestModal Closed",
  render: () => <Case startOpen={false} />,
};

export const OpenStory: StoryObj<typeof OpenPullRequestModal> = {
  name: "OpenPullRequestModal Open",
  render: () => <Case startOpen />,
};

/** closed by its caller, as the desktop app's menu does on "Settings" */
function ClosedByCaller(): ReactNode {
  const [visible, setVisible] = useState(true);
  return (
    <View className="gap-m bg-screen p-l">
      <View className="flex-row">
        <Button
          text="Open again"
          onPress={() => {
            setVisible(true);
          }}
        />
      </View>
      <OpenPullRequestModal
        visible={visible}
        onClose={() => {
          setVisible(false);
        }}
        onOpen={() => {
          setVisible(false);
        }}
      />
      <Button
        text="Command"
        onPress={() => {
          setVisible(false);
        }}
      />
    </View>
  );
}

export const ClosedByCallerStory: StoryObj<typeof OpenPullRequestModal> = {
  name: "OpenPullRequestModal Closed by its caller",
  render: () => <ClosedByCaller />,
  play: async () => {
    const field = await screen.findByRole("textbox", { name: "Pull request" });
    await userEvent.type(field, "reviewflow/reviewflow#1");
    // under the modal: pressed as a menu command would, past the backdrop
    screen.getByText("Command").closest("button")?.click();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    screen.getByText("Open again").closest("button")?.click();
    await expect(
      await screen.findByRole("textbox", { name: "Pull request" }),
    ).toHaveValue("");
  },
};
