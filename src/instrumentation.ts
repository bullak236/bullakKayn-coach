export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { hydrateProcessEnvFromLocalFile } = await import(
      '@/lib/localEnvStore'
    );
    hydrateProcessEnvFromLocalFile();

    const { ensureAutoCaptureInitialized } = await import(
      '@/lib/personalAutoCapture'
    );
    await ensureAutoCaptureInitialized();

    const { createAutomaticBackup } = await import('@/lib/autoBackupManager');
    void createAutomaticBackup().catch(() => undefined);
  }
}
