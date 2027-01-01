import { paidFeaturesContactEmail } from "@reviewflow/modules";
import { ExternalLinkText, Paragraph, Text, View } from "alouette";
import type { ReactNode } from "react";
import { PageContainer } from "#/components/page-container.tsx";
import { AppScreenshot } from "./AppScreenshot.tsx";
import { VisitorDownload } from "./DownloadButtons.tsx";
import { DownloadsSection } from "./DownloadsSection.tsx";
import type { VisitorSystem } from "./downloads.ts";
import {
  boardScreenshot,
  readingOrderScreenshot,
  repositoryScreenshot,
  reviewScreenshot,
} from "./screenshots.ts";

/** wider than the text: the pictures are of a desktop window */
const pictureContainerClassName = "mx-auto w-full max-w-[1360px] px-m md:px-l";

/** on a phone, the left of the picture at a size that reads, not the whole of it */
const croppedPictureClassName = "max-w-none max-md:w-[860px]";

interface SectionHeadingProps {
  children: string;
}

function SectionHeading({ children }: SectionHeadingProps): ReactNode {
  return (
    <Text
      role="heading"
      aria-level={2}
      className="font-heading-extrabold text-2xl leading-tight md:text-3xl"
    >
      {children}
    </Text>
  );
}

interface FactProps {
  title: string;
  children: string;
}

function Fact({ title, children }: FactProps): ReactNode {
  return (
    <View className="gap-xs md:flex-1">
      <Text
        role="heading"
        aria-level={2}
        className="font-heading-bold text-xl leading-tight"
      >
        {title}
      </Text>
      <Paragraph>{children}</Paragraph>
    </View>
  );
}

interface DesktopScreenProps {
  system: VisitorSystem;
  onCopyLink: () => Promise<void>;
}

/** What the desktop app brings to a reviewer, and its files. */
export function DesktopScreen({
  system,
  onCopyLink,
}: DesktopScreenProps): ReactNode {
  return (
    <View className="gap-[72px] py-xl lg:gap-[104px] lg:py-xxl">
      <View className="gap-xl lg:gap-xxl">
        <PageContainer className="gap-l">
          <Text
            role="heading"
            aria-level={1}
            className="font-heading-extrabold text-3xl leading-tight md:text-4xl"
          >
            Review a whole pull request in one window
          </Text>
          <View className="gap-l lg:flex-row lg:gap-xxl">
            <Paragraph className="max-w-[560px] text-lg lg:flex-1">
              The diff, conversation, commits, checks and merge of any pull
              request your GitHub CLI login can open. No reviewflow account
              needed.
            </Paragraph>
            <View className="lg:w-[620px]">
              <VisitorDownload system={system} onCopyLink={onCopyLink} />
            </View>
          </View>
        </PageContainer>
        <View className={pictureContainerClassName}>
          <AppScreenshot
            eager
            screenshot={reviewScreenshot}
            className="max-md:h-[560px]"
            imageClassName={croppedPictureClassName}
          />
        </View>
      </View>

      <View className="gap-l">
        <PageContainer className="gap-m lg:flex-row lg:gap-xxl">
          <View className="lg:flex-1">
            <SectionHeading>Start at the entry point</SectionHeading>
          </View>
          <Paragraph className="lg:flex-1">
            Read the file the change starts from, then the changed files it
            imports, each with its tests right below. Experimental, for
            TypeScript: turn it on above the diff.
          </Paragraph>
        </PageContainer>
        <View className={pictureContainerClassName}>
          <AppScreenshot
            screenshot={readingOrderScreenshot}
            className="max-md:h-[380px]"
            imageClassName={croppedPictureClassName}
          />
        </View>
      </View>

      <PageContainer className="gap-xl md:flex-row">
        <Fact title="Diffs from your clone">
          Git reads the diff on your disk, with no limit on the number of files.
          No clone yet? The app can make it.
        </Fact>
        <Fact title="Drafts that stay">
          A comment or a review you have not sent is still there when you come
          back, for 7 days.
        </Fact>
        <Fact title="Private">
          The app listens on your computer only and reaches GitHub with your own
          login. It has no analytics.
        </Fact>
      </PageContainer>

      <PageContainer className="gap-[72px] lg:flex-row lg:gap-xxl">
        <View className="gap-l md:flex-row md:gap-xl lg:w-[340px] lg:flex-col lg:gap-l">
          <View className="gap-sm md:flex-1 lg:min-h-[168px] lg:flex-none">
            <SectionHeading>Your worktrees</SectionHeading>
            <Paragraph>
              Check out a pull request in a worktree of its own, commit the
              files you pick, and delete the finished branches at once. One with
              work saved nowhere else is kept.
            </Paragraph>
          </View>
          <AppScreenshot
            screenshot={repositoryScreenshot}
            className="w-full max-w-[340px]"
          />
        </View>
        <View className="min-w-0 gap-l lg:flex-1">
          <View className="gap-sm lg:min-h-[168px]">
            <SectionHeading>What waits for you</SectionHeading>
            <Paragraph className="max-w-[560px]">
              {
                "Connected to reviewflow, the app opens on the reviews asked of you and your own pull requests, updated live. It takes an API token, given on request: "
              }
              <ExternalLinkText
                size="sm"
                icon={null}
                href={`mailto:${paidFeaturesContactEmail}`}
                text={paidFeaturesContactEmail}
              />
              .
            </Paragraph>
          </View>
          <AppScreenshot
            screenshot={boardScreenshot}
            className="max-md:h-[460px] lg:h-[724px]"
            imageClassName="max-w-none max-md:w-[640px] lg:h-full lg:object-cover lg:object-left-top"
          />
        </View>
      </PageContainer>

      <PageContainer>
        <DownloadsSection />
      </PageContainer>
    </View>
  );
}
