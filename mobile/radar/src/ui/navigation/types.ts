import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  Setup: undefined;
  /** The subjects as chips, the one shown (`subjectId`, else the first) with its briefings. */
  Home: { readonly subjectId?: string } | undefined;
  /** A new subject's form, or a subject's (`id`). */
  Edit: { readonly id?: string } | undefined;
  Bin: undefined;
  Settings: { readonly section?: string } | undefined;
  Appearance: { readonly section?: string } | undefined;
  Account: undefined;
  Erase: undefined;
  Admin: { readonly section?: string } | undefined;
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;
