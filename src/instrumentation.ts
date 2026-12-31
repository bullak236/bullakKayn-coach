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
  }
}
