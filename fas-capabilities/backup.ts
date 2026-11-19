/**
 * Validated backup and browser file export for device-local data.
 * Not fas.kv and not an account backup.
 * Installation and removal do not delete saved data or edited files.
 * previewBackup shows counts before any write. Validate the envelope before
 * writes and require an explicit merge or replace.
 * The app supplies apply and restore callbacks. If apply fails, the SDK attempts
 * to restore the snapshot; if that callback also fails, result.reason is
 * 'rollback' and stored data may be partial. Surface that failure; never claim
 * success or that the previous data is intact unless the result confirms it.
 */
export {
  exportBackup,
  previewBackup,
  importBackup,
  shareOrDownloadBackup,
  registerBackupCapability,
  mountBackupExample,
} from '@freeappstore/sdk/backup';
