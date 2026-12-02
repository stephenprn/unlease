/**
 * What other apps hand Wallet (Wallet's side of the Intake TurboModule): a `.pkpass`, a ticket's PDF,
 * a card's pictures, copied into the cache. A missing module reads as « nothing was shared », never a crash.
 */
import NativeIntake, { type SharedPayload } from '../../../shared/specs/NativeIntake';

export type Share = SharedPayload;

/** IntakeModule's `mimeType` for an Apple Wallet pass. */
export const PASS_MIME = 'application/vnd.apple.pkpass';

export async function takePendingShare(): Promise<Share | null> {
  if (!NativeIntake) return null;
  try {
    const share = await NativeIntake.takePendingShare();
    return share.id ? share : null;
  } catch {
    return null;
  }
}

export function onShare(listener: (share: Share) => void): () => void {
  if (!NativeIntake) return () => {};
  const subscription = NativeIntake.onShare(share => {
    if (share.id) listener(share);
  });
  return () => subscription.remove();
}
