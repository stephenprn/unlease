/**
 * Google Tasks' export read on the phone (android/.../importing/TasksArchiveModule): `Tasks.json`
 * picked alone, or read out of Takeout's `.zip`. Tasks' own module, reached through React Native's
 * interop; missing (a test, an older native build), nothing reads.
 */
import { NativeModules } from 'react-native';

interface TasksArchive {
  readExport(path: string): Promise<string>;
}

const archive = (NativeModules as { TasksArchive?: TasksArchive }).TasksArchive ?? null;

export type ExportText = { readonly status: 'ok'; readonly text: string } | { readonly status: 'missing' } | { readonly status: 'error' };

export async function readExport(path: string): Promise<ExportText> {
  if (!archive) return { status: 'error' };
  try {
    return { status: 'ok', text: await archive.readExport(path) };
  } catch (error) {
    return (error as { code?: string }).code === 'missing' ? { status: 'missing' } : { status: 'error' };
  }
}
