import type { RepositoryLabels } from "@reviewflow/modules";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTransportClientIsReady } from "react-liwi";

export type RepositoryLabelsState =
  | { status: "loading" }
  | { status: "failed"; error: unknown }
  | { status: "loaded"; labels: RepositoryLabels };

export type LoadRepositoryLabels = (
  repositoryId: number,
) => Promise<RepositoryLabels>;

interface UseRepositoryLabelsResult {
  state: RepositoryLabelsState;
  /** reads them again, keeping the ones shown until then */
  reload: () => Promise<void>;
}

/**
 * The labels are read once, not subscribed to: they come from three stores,
 * one of which the webapp server does not follow.
 */
export const useRepositoryLabels = (
  load: LoadRepositoryLabels,
  repositoryId: number,
): UseRepositoryLabelsResult => {
  const isReady = useTransportClientIsReady();
  const [state, setState] = useState<RepositoryLabelsState>({
    status: "loading",
  });
  const lastRequest = useRef(0);

  const fetchLabels = useCallback(async (): Promise<void> => {
    lastRequest.current += 1;
    const request = lastRequest.current;
    try {
      const labels = await load(repositoryId);
      if (request === lastRequest.current) {
        setState({ status: "loaded", labels });
      }
    } catch (error: unknown) {
      if (request === lastRequest.current) {
        setState({ status: "failed", error });
      }
    }
  }, [load, repositoryId]);

  useEffect(() => {
    if (!isReady) return;
    fetchLabels().catch(() => undefined);
    return () => {
      // a later request, or none: whatever is in flight no longer applies
      lastRequest.current += 1;
    };
  }, [isReady, fetchLabels]);

  return { state, reload: fetchLabels };
};
