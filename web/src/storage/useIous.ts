import { useCallback, useEffect, useRef, useState } from "react";
import type { Iou } from "../types/iou";
import { loadIous, storageProblem } from "./ious";

export type IousState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; ious: Iou[] };

/** Load saved IOUs for a screen. `reload` keeps the current list on show until the new one arrives. */
export function useIous() {
  const [state, setState] = useState<IousState>({ status: "loading" });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    const result = await loadIous();
    if (request !== latest.current) return; // A newer load, or leaving the screen, replaced this one.
    setState(result.ok ? { status: "ready", ious: result.value } : { status: "error", message: storageProblem(result.reason) });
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
