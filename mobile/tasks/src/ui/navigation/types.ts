import type { NativeStackScreenProps } from '@react-navigation/native-stack';

/** What the home shows: « Ma journée », « Suivies », or a list (`list:<id>`). */
export type HomePlace = 'today' | 'starred' | `list:${string}`;

export type RootStackParamList = {
  Setup: undefined;
  /** The day, the starred tasks or a list, under the tabs (`place`); `list` from a link (`list/<id>`). */
  Home: { readonly place?: HomePlace; readonly list?: string } | undefined;
  /**
   * A task (`id`), or a new one: in a list (`listId`), planned for today (`today`), a subtask
   * (`parentId`), or filled in by a link (`title`, `notes`, `ref` as `note:<id>`: Carnet's « Ajouter à Tasks »).
   */
  Task: { readonly id?: string; readonly listId?: string; readonly today?: string; readonly parentId?: string; readonly title?: string; readonly notes?: string; readonly ref?: string } | undefined;
  /** « Planifier ma journée ». */
  Plan: undefined;
  /** « Faire le point » on a day (today's by default, or a day gone by with tasks left over). */
  Review: { readonly day?: string } | undefined;
  Routines: undefined;
  History: undefined;
  HistoryDay: { readonly day: string };
  Bin: undefined;
  /** Google Tasks' import (Réglages › Données). */
  Import: undefined;
  Settings: { readonly section?: string } | undefined;
  Appearance: { readonly section?: string } | undefined;
  /** « Compte »; a search hands it its place's `section`, which it has no use for. */
  Account: { readonly section?: string } | undefined;
  /** One of the person's own settings kept on the server (`OWN_SETTINGS`: their week, their Immich…), from Réglages' « Sur tous vos appareils », a search or an old address of the Administration. */
  OwnSetting: { readonly section?: string } | undefined;
  Erase: undefined;
  Admin: { readonly section?: string } | undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
