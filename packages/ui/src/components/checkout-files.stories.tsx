import type { Meta, StoryObj } from "@storybook/react-native";
import { Box, View } from "alouette";
import type { ReactNode } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import type { CheckoutFileEditorProps } from "./checkout-files.tsx";
import { CheckoutFileEditor } from "./checkout-files.tsx";

const config =
  '{\n  "repos": {\n    "reviewflow/api": "/home/ada/api"\n  },\n  "port": 8085\n}\n';
const outside = config.replace("8085", "9000");
const readme =
  "# Notes\n\nA [link](https://example.com), `code` and **bold**.\n\n> [!WARNING]\n> Read this first.\n\n```ts\nconst answer = 42;\n```\n";

const textFile = (source: string): CheckoutFileEditorProps["read"] => ({
  value: { status: "text", source },
  error: null,
  loading: false,
});

/** 1600 × 900, wider than the story: scaled down */
const wideImage =
  "iVBORw0KGgoAAAANSUhEUgAABkAAAAOEAgMAAACEIxUxAAAACVBMVEX5cxY7gvYixV6Y5jMXAAAGRUlEQVR42u3RAQ0AMBCEsDM5k1P5PkhxQLpFepEGBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECBAgQIECAAAECJA5SGfmRgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgAABAgQIECBAgMRBDrUpBp4I8hPUAAAAAElFTkSuQmCC";
/** 24 × 24, on a transparent ground: shown at its own size */
const iconImage =
  "iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAMAAADXqc3KAAAABlBMVEX////hHUh6icxXAAAAAXRSTlMAQObYZgAAAD1JREFUKM9jYKAAMIIADmFMKUZkgEscSYaREYcMLglGRhwyuCQYGXHI0EOCdOeSESS4Qxd3fOCOQTxxjg4Ad7oBTnpyXA8AAAAASUVORK5CYII=";

const imageFile = (base64: string): CheckoutFileEditorProps["read"] => ({
  value: {
    status: "image",
    mediaType: "image/png",
    base64,
    bytes: atob(base64).length,
  },
  error: null,
  loading: false,
});

function File(props: Partial<CheckoutFileEditorProps>): ReactNode {
  return (
    <View className="h-[360px]">
      <CheckoutFileEditor
        path="config.json"
        read={textFile(config)}
        onSave={(source) =>
          Promise.resolve({ status: "saved", source, warnings: [] })
        }
        {...props}
      />
    </View>
  );
}

const meta = {
  component: CheckoutFileEditor,
  parameters: { componentSubtitle: "One file of a checkout, edited as text" },
  args: { path: "config.json", read: textFile(config), onSave: fn() },
  render: (args) => (
    <View className="h-[360px]">
      <CheckoutFileEditor {...args} />
    </View>
  ),
} satisfies Meta<typeof CheckoutFileEditor>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "CheckoutFileEditor Preview",
};

export const VariantsStory: StoryObj<typeof CheckoutFileEditor> = {
  name: "CheckoutFileEditor Variants",
  render: () => (
    <Story>
      <Story.Section title="markdown">
        <File path="README.md" read={textFile(readme)} />
      </Story.Section>
      <Story.Section title="image, larger than the room">
        <File path="screenshot.png" read={imageFile(wideImage)} />
      </Story.Section>
      <Story.Section title="image, small">
        <File path="icon.png" read={imageFile(iconImage)} />
      </Story.Section>
      <Story.Section title="image, unreadable">
        <File path="broken.png" read={imageFile(btoa("not an image"))} />
      </Story.Section>
      <Story.Section title="binary">
        <File
          path="archive.zip"
          read={{ value: { status: "binary" }, error: null, loading: false }}
        />
      </Story.Section>
      <Story.Section title="no longer there">
        <File
          read={{ value: { status: "absent" }, error: null, loading: false }}
        />
      </Story.Section>
      <Story.Section title="unreadable">
        <File read={{ value: null, error: "EACCES", loading: false }} />
      </Story.Section>
    </Story>
  ),
};

export const ConflictStory: StoryObj<typeof CheckoutFileEditor> = {
  name: "CheckoutFileEditor Conflict",
  render: () => (
    <Box className="p-m">
      <File
        onSave={() => Promise.resolve({ status: "conflict", source: outside })}
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = await canvas.findByRole("textbox", { name: "config.json" });
    await userEvent.click(editor);
    await userEvent.keyboard("// mine");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));

    // what the file holds now, beside the draft, before choosing
    await expect(
      await canvas.findByRole("button", { name: "Keep my edits" }),
    ).toBeVisible();
    await waitFor(async () => {
      await expect(editor).toHaveTextContent('"port": 9000');
    });
    await expect(editor).toHaveTextContent('"port": 8085');
  },
};
