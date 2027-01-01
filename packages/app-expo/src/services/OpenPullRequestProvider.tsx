import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { createContext, use, useCallback, useState } from "react";
import { OpenPullRequestModal } from "./OpenPullRequestModal.tsx";
import { prefetchPullRequest } from "./prefetchPullRequest.ts";
import { useDesktopCommands } from "./useDesktopCommands.ts";

const OpenPullRequestContext = createContext<(() => void) | null>(null);

/** Opens the modal asking for a pull request. */
export const useOpenPullRequestModal = (): (() => void) => {
  const open = use(OpenPullRequestContext);
  if (open === null) throw new Error("Missing OpenPullRequestProvider");
  return open;
};

/**
 * The one "open a pull request" modal, over whichever screen asks for it, and
 * the commands of the desktop app's menu.
 */
export function OpenPullRequestProvider({
  children,
}: {
  children: ReactNode;
}): ReactNode {
  const router = useRouter();
  const pathname = usePathname();
  const client = useQueryClient();
  const [opening, setOpening] = useState(false);
  const show = useCallback(() => {
    setOpening(true);
  }, []);

  useDesktopCommands((command) => {
    if (command === "openPullRequest") {
      show();
      return;
    }
    setOpening(false);
    // already there: navigating again could drop what is being edited
    if (pathname !== "/settings") router.navigate("/settings");
  });

  return (
    <OpenPullRequestContext value={show}>
      {children}
      <OpenPullRequestModal
        visible={opening}
        onClose={() => {
          setOpening(false);
        }}
        onOpen={(ref) => {
          setOpening(false);
          // started before the screen mounts, which asks for the same queries
          prefetchPullRequest(client, ref).catch(() => undefined);
          router.push({
            pathname: "/pull-request",
            params: { repo: ref.ownerRepo, number: String(ref.number) },
          });
        }}
      />
    </OpenPullRequestContext>
  );
}
