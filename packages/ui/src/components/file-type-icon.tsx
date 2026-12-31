import { isAttachablePath } from "@reviewflow/sdk";
import { Icon } from "alouette";
import { FileTypeIcon as AlouetteFileTypeIcon } from "alouette-file-tree";
import { TestTubeRegularIcon } from "alouette-icons/phosphor-icons/TestTube";
import type { ReactNode } from "react";

interface FileTypeIconProps {
  path: string;
  size: number;
}

/**
 * alouette's glyph of a file's type, which knows a test by its name only: what
 * the reading order attaches to a file from its directory (a fixture, a mock,
 * a helper of the tests) takes the test's glyph too.
 */
export function FileTypeIcon({ path, size }: FileTypeIconProps): ReactNode {
  return isAttachablePath(path) ? (
    <Icon icon={<TestTubeRegularIcon />} size={size} className="text-muted" />
  ) : (
    <AlouetteFileTypeIcon path={path} size={size} />
  );
}
