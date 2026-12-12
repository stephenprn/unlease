/**
 * How this phone names itself to the server (« Vos appareils »): Android's model, as its settings show
 * it (« Pixel 9 »). A build or a test without the constants says « Android ».
 */
import { Platform } from 'react-native';

export function deviceModel(): string {
  const constants = (Platform as { constants?: { Model?: unknown; Brand?: unknown } }).constants;
  const model = typeof constants?.Model === 'string' ? constants.Model.trim() : '';
  return model || 'Android';
}
