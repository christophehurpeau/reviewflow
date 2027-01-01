import {
  AppHeaderActions,
  AppHeaderBrand,
  BrandLogo,
  ColorModePicker,
  HeaderNav,
  HeaderNavItem,
  View,
} from "alouette";
import { ChecksRegularIcon } from "alouette-icons/phosphor-icons/Checks";
import { Link, usePathname, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useColorModePreference } from "./ColorModeProvider.tsx";
import { DesktopUpdateButton } from "./DesktopUpdateButton.tsx";
import { LiveIndicator } from "./LiveIndicator.tsx";
import { WindowHeader } from "./WindowHeader.tsx";
import { useMacTitleBar } from "./useMacTitleBar.ts";

const pullRequestsHref = "/";
const reposHref = "/repos";
const settingsHref = "/settings";

/** A detail screen is reached from its list, so the list is what the nav marks as current. */
const sectionOf = (pathname: string): string => {
  if (pathname.startsWith(settingsHref)) return settingsHref;
  if (pathname === reposHref || pathname === "/repo") return reposHref;
  return pullRequestsHref;
};

/** The bar over every screen: the sections, the live connection, the color mode. */
export function AppHeader(): ReactNode {
  const router = useRouter();
  const pathname = usePathname();
  const { preference, setPreference } = useColorModePreference();
  const titleBar = useMacTitleBar();

  return (
    <WindowHeader
      titleBar={titleBar}
      brand={
        <AppHeaderBrand
          title="reviewflow"
          brandLogo={<BrandLogo icon={<ChecksRegularIcon />} />}
          href={pullRequestsHref}
          onPress={(event) => {
            event.preventDefault();
            router.navigate(pullRequestsHref);
          }}
        />
      }
      actions={
        <AppHeaderActions>
          {/* a Badge is self-start and takes no className: centred by its wrapper */}
          <View className="items-center justify-center">
            <LiveIndicator />
          </View>
          <DesktopUpdateButton />
          <ColorModePicker value={preference} onValueChange={setPreference} />
        </AppHeaderActions>
      }
    >
      <HeaderNav aria-label="Sections" value={sectionOf(pathname)}>
        <Link asChild href={pullRequestsHref}>
          <HeaderNavItem label="Pull requests" />
        </Link>
        <Link asChild href={reposHref}>
          <HeaderNavItem label="Repositories" />
        </Link>
        <Link asChild href={settingsHref}>
          <HeaderNavItem label="Settings" />
        </Link>
      </HeaderNav>
    </WindowHeader>
  );
}
