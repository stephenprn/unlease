import type { NativeStackScreenProps } from '@react-navigation/native-stack';

/** What the home shows: the pages, or the protected section's. */
export type PagesView = 'pages' | 'protected';

export type RootStackParamList = {
  Setup: undefined;
  /**
   * The pages' home: the recent pages and every top-level one; `capture` (the launcher's shortcuts): a
   * new page, or the search; `view`: its protected section (`pages/services/protectedPages`), as Carnet's
   * board shows its own, or back to the pages.
   */
  Pages: { readonly capture?: 'page' | 'search'; readonly view?: PagesView } | undefined;
  /** `block`: opened at that block (a source Claude cited, a link's `#block`), scrolled to and lit a moment. */
  Page: { id: string; block?: string };
  /** A page's past versions, kept by the server: the list, then one read-only and restored. */
  Versions: { page: string };
  /** A page's drawing block, drawn on the whole screen. */
  Drawing: { page: string; block: string };
  /** The pages in the bin. */
  Trash: undefined;
  /** Réglages, or one of its sections, landed on from a search (`language`, `data`, the app's own…). */
  Settings: { readonly section?: string } | undefined;
  /** Réglages' « Apparence » page, or one of its sections (`appearance`, `colors`, `ground`), from its row or a search. */
  Appearance: { readonly section?: string } | undefined;
  /** « Compte »; a search hands it its place's `section`, which it has no use for. */
  Account: { readonly section?: string } | undefined;
  /** One of the person's own settings kept on the server (`OWN_SETTINGS`: their week, their Immich…), from Réglages' « Sur tous vos appareils », a search or an old address of the Administration. */
  OwnSetting: { readonly section?: string } | undefined;
  /** Réglages › Données › « Importer »: Markdown files read as pages. */
  Import: undefined;
  /** Réglages › Données › « Effacer des données ». */
  Erase: undefined;
  /** The Administration's home, or one of its sections (`server`, `reading`, `seerr`…). */
  Admin: { readonly section?: string } | undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
