import { useState } from "react";

/** An unsaved edit form's values for one record, kept by App so they survive a trip to Profile and back. */
export interface RouteDraft<T> {
  draft: T | null;
  start: (draft: T) => void;
  update: (update: (d: T) => T) => void;
  end: () => void;
}

/** One draft at a time. `forId(id)` gives that record's draft (null when another record is being edited). */
export function useRouteDraft<T>() {
  const [edit, setEdit] = useState<{ id: string; draft: T } | null>(null);
  return (id: string): RouteDraft<T> => ({
    draft: edit?.id === id ? edit.draft : null,
    start: (draft) => setEdit({ id, draft }),
    update: (update) => setEdit((e) => (e && e.id === id ? { id, draft: update(e.draft) } : e)),
    end: () => setEdit(null),
  });
}
