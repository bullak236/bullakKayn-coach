export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureAutoCaptureInitialized } = await import(
      '@/lib/personalAutoCapture'
    );
    await ensureAutoCaptureInitialized();
  }
}
