import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  Setup: undefined;
  /** « Commencer une séance », the routines, the latest sessions. */
  Home: undefined;
  /** A session started from the launcher's shortcut (`unlease-sport://start`), or the one running opened. */
  Start: undefined;
  /** A session as it runs, or as it went. */
  Session: { readonly id: string };
  History: undefined;
  Exercises: undefined;
  /** An exercise and one's progress on it. */
  Exercise: { readonly id: string };
  Routine: { readonly id: string };
  Bin: undefined;
  Settings: { readonly section?: string } | undefined;
  Appearance: { readonly section?: string } | undefined;
  /** « Compte »; a search hands it its place's `section`, which it has no use for. */
  Account: { readonly section?: string } | undefined;
  /**
   * One of the person's own settings kept on the server, from Réglages' « Sur tous vos appareils », a
   * search or an old address of the Administration; `strava`: back from Strava's page (`connected`, `refused`).
   */
  OwnSetting: { readonly section?: string; readonly strava?: string } | undefined;
  Erase: undefined;
  Admin: { readonly section?: string } | undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
