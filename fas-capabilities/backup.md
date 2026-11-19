# Validated backup

Requires @freeappstore/sdk/backup and the persistence capability.
Requires @freeappstore/sdk >=0.16.21. This recipe copies app-owned device-local data; it does not upload to fas.kv.
Example (replace the app-owned schema and merge policy):
```ts
import {
  exportBackup, previewBackup, importBackup, shareOrDownloadBackup,
  type BackupSchema, type ImportMode,
} from '@freeappstore/sdk/backup';

type Notes = { notes: string[] };
const schema: BackupSchema<Notes> = {
  supportedVersions: [1],
  validate: (value: unknown): value is Notes =>
    typeof value === 'object' && value !== null && 'notes' in value &&
    Array.isArray(value.notes) && value.notes.every(note => typeof note === 'string'),
  counts: data => ({ notes: data.notes.length }),
};

export async function exportNotes(data: Notes) {
  const envelope = await exportBackup({ appId: 'notes', data });
  if (!envelope.ok) return envelope;
  // Handle failures and method === 'text' in the UI; expose its copyable text.
  // The returned download handle also has release() for explicit URL cleanup.
  return shareOrDownloadBackup({ envelope: envelope.value });
}

export function inspectNotes(raw: unknown) {
  // Check result.ok, then show result.value.preview.counts before asking for mode.
  return previewBackup(raw, schema);
}

export function restoreNotes(
  raw: unknown,
  mode: ImportMode, // User must choose. Never default to replacement.
  storage: {
    read(): Promise<Notes>;
    write(data: Notes): Promise<void>; // Must throw if the underlying write fails.
  },
) {
  return importBackup({
    raw, mode, schema,
    snapshot: () => storage.read(),
    apply: async (incoming, selectedMode) => {
      const next = selectedMode === 'replace' ? incoming : {
        notes: [...new Set([...(await storage.read()).notes, ...incoming.notes])],
      };
      await storage.write(next);
    },
    restore: snapshot => storage.write(snapshot),
  });
  // Check result.ok. reason === 'rollback' means stored data may be partial.
}
```

Call previewBackup before import; validation and checksum checks finish before
the SDK asks the app to apply any writes. Pass merge or replace explicitly. The
app supplies the apply and restore callbacks. After an apply failure the SDK
attempts to restore the saved snapshot. A successful restore is reported as a
failed import with the previous data restored. If restore fails, the result is
{ ok: false, reason: 'rollback' }, stored data may be partial, and the app must
surface the failure and provide a recovery path; do not claim old bytes or success.
shareOrDownloadBackup shares the file, downloads it, or returns JSON text, and
revokes any object URL it created. Installation and removal do not delete app data.
See https://github.com/freeappstore-online/platform/blob/main/docs/sdk.md
