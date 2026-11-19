import { useCallback, useEffect, useRef, useState } from "react";
import type { StorageResult } from "@freeappstore/sdk/persist";
import { useToast } from "@freeappstore/sdk/ui";
import type { Iou, Person } from "../types/iou";
import { loadData, storageProblem } from "./ious";

export type IousState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; ious: Iou[]; people: Person[] };

/** Load saved people and IOUs for a screen. `reload` keeps the current data on show until the new data arrives. */
export function useIous() {
  const [state, setState] = useState<IousState>({ status: "loading" });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    const result = await loadData();
    if (request !== latest.current) return; // A newer load, or leaving the screen, replaced this one.
    setState(result.ok ? { status: "ready", ...result.value } : { status: "error", message: storageProblem(result.reason) });
  }, []);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    void reload();
  }, [reload]);

  useEffect(() => {
    void reload();
    return () => {
      latest.current += 1;
    };
  }, [reload]);

  return { state, reload, retry };
}

/**
 * Save one change to an IOU and report it honestly: "success" only after the
 * save commits, an error otherwise. `after` runs once the change is saved
 * (default: reload the list). Resolves true only when the change was made.
 */
export function useIouSaver(reload: () => Promise<void>) {
  const toast = useToast();
  // Blocks a second press while a change is still being saved.
  const saving = useRef(false);
  return async (action: () => Promise<StorageResult<unknown>>, success: string, after: () => unknown = reload) => {
    if (saving.current) return false;
    saving.current = true;
    try {
      const result = await action();
      if (!result.ok) {
        toast.show(`Couldn't save. ${storageProblem(result.reason)}`, { variant: "error" });
        return false;
      }
      await after();
      // No value means the IOU had already gone, for example deleted in another tab.
      if (!result.value) {
        toast.show("That IOU is no longer on this device.", { variant: "error" });
        return false;
      }
      toast.show(success, { variant: "success" });
      return true;
    } finally {
      saving.current = false;
    }
  };
}
