import type { Meta, StoryObj } from "@storybook/react-native";
import { AppHeaderActions, AppHeaderBrand, BrandLogo, Button } from "alouette";
import { ChecksRegularIcon } from "alouette-icons/phosphor-icons/Checks";
import type { ReactNode } from "react";
import { expect, screen } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { WindowHeader } from "./WindowHeader.tsx";

function Example({ titleBar }: { titleBar: boolean }): ReactNode {
  return (
    <WindowHeader
      titleBar={titleBar}
      brand={
        <AppHeaderBrand
          title="reviewflow"
          brandLogo={<BrandLogo icon={<ChecksRegularIcon />} />}
        />
      }
      actions={
        <AppHeaderActions>
          <Button size="sm" text="Restart to update" />
        </AppHeaderActions>
      }
    />
  );
}

const meta = {
  component: WindowHeader,
  parameters: {
    componentSubtitle:
      "The app's header, which stands for the title bar in the macOS app",
  },
  args: { titleBar: true },
  render: ({ titleBar }) => <Example titleBar={titleBar} />,
} satisfies Meta<typeof WindowHeader>;

export default meta;

export const PreviewStory: StoryObj<typeof WindowHeader> = {
  name: "WindowHeader Preview",
};

export const VariantsStory: StoryObj<typeof WindowHeader> = {
  name: "WindowHeader Variants",
  render: () => (
    <Story>
      <Story.Section title="macOS app, room for the window buttons">
        <Example titleBar />
      </Story.Section>
      <Story.Section title="full screen, browser, other systems">
        <Example titleBar={false} />
      </Story.Section>
    </Story>
  ),
};

const appRegion = (element: Element): string =>
  getComputedStyle(element).getPropertyValue("app-region");

export const DragsTheWindowStory: StoryObj<typeof WindowHeader> = {
  name: "WindowHeader Drags the window",
  play: async () => {
    const banner = await screen.findByRole("banner");
    // as in the app, whose root is `#root`: what is beside it is an overlay
    const root = banner.closest("body > *");
    if (root === null) throw new Error("not in the page");
    const { id } = root;
    root.id = "root";
    await expect(appRegion(banner)).toBe("drag");
    await expect(
      appRegion(screen.getByRole("button", { name: "Restart to update" })),
    ).toBe("no-drag");
    root.id = id;
  },
};

export const LeavesTheWindowStory: StoryObj<typeof WindowHeader> = {
  name: "WindowHeader Leaves the window",
  args: { titleBar: false },
  play: async () => {
    await expect(appRegion(await screen.findByRole("banner"))).not.toBe("drag");
  },
};
