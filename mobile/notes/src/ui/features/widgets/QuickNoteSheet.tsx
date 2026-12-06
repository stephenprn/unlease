/**
 * A note written over the home screen (Actions rapides, a label's widget): the editor's title and
 * words, or its items for a list, the photos picked for it above them, and the label it wears at
 * its foot as on its card. Nothing is written before « Enregistrer », then all
 * of it at once; closing on something typed asks first, as the link field does.
 */
import React, { useState } from 'react';
import { Image, Keyboard, StyleSheet, View } from 'react-native';

import { SHAPES } from '@unlease/design/shapes';
import { t } from '@unlease/core/i18n';
import { TEXT_LIMITS } from '@unlease/notes/sync/types';
import type { MediaFile } from '@shared/platform/media';
import { useLibraryStore } from '@app/store/libraryStore';
import type { CapturedNote } from '@app/store/actions';

import { AppText, Button, CheckMark, EdgeScrollView, FormFoot, LabelMark, NewItemField, Organic, Sheet, SHEET_INSET, SheetScroll, TextField, useUnsaved } from '../../components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme } from '@shared/ui/theme/ThemeProvider';

export interface QuickNoteSheetProps {
  readonly visible: boolean;
  readonly kind: 'text' | 'checklist';
  /** The label it is born with ('' for none). */
  readonly labelId: string;
  /** Picked or taken before the sheet opened. */
  readonly photos: readonly MediaFile[];
  readonly onDismiss: () => void;
  readonly onSave: (note: Omit<CapturedNote, 'photos'>) => void;
}

const CHIP = corners(SHAPES.chip);
const FRAME = corners(SHAPES.frame);
/** A photo's frame in the strip: the height of two lines of words, as wide as the photo makes it (3:4 to 4:3). */
const PHOTO_HEIGHT = 72;

export function QuickNoteSheet({ visible, kind, labelId, photos, onDismiss, onSave }: QuickNoteSheetProps) {
  const theme = useTheme();
  const label = useLibraryStore(s => (labelId ? s.labels[labelId] : undefined));
  const shownLabel = label && label.deletedAt === null ? label : undefined;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [item, setItem] = useState('');
  const [items, setItems] = useState<readonly string[]>([]);

  const list = kind === 'checklist';
  const typedItems = item.trim() ? [...items, item.trim()] : items;
  const holds = !!title.trim() || (list ? typedItems.length > 0 : !!body.trim()) || photos.length > 0;
  const unsaved = useUnsaved(visible && holds);
  const dismiss = unsaved.guard(onDismiss);

  const save = () => {
    Keyboard.dismiss();
    unsaved.saved();
    onSave({ kind, title: title.trim(), body: body.replace(/\s+$/, ''), items: typedItems, labelIds: shownLabel ? [shownLabel.id] : [] });
  };
  const addItem = () => {
    setItems(current => [...current, item.trim()]);
    setItem('');
  };

  // The label it wears is its chip, as at the foot of its editor.
  const heading = list ? t('New list') : t('New note');

  return (
    <>
      <Sheet visible={visible} onDismiss={dismiss} title={heading} keepsKeyboard={list}>
        <SheetScroll contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {photos.length > 0 ? (
            <EdgeScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos} style={styles.photoStrip}>
              {photos.map(photo => (
                <Organic key={photo.path} style={[styles.photo, FRAME, { width: photoWidth(photo), backgroundColor: theme.color.paperHigh, borderColor: theme.color.hairline }]}>
                  <Image source={{ uri: photo.path.startsWith('file://') ? photo.path : `file://${photo.path}` }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
                </Organic>
              ))}
            </EdgeScrollView>
          ) : null}
          <TextField kind="text" value={title} onChangeText={setTitle} placeholder={t('Title')} accessibilityLabel={t('Title')} maxLength={TEXT_LIMITS.note.title} returnKeyType="next" submitBehavior="submit" />
          {list ? (
            <>
              {items.map((text, k) => (
                <View key={k} style={styles.item}>
                  <CheckMark checked={false} recede />
                  <AppText variant="body" numberOfLines={2} style={styles.flex}>
                    {text}
                  </AppText>
                </View>
              ))}
              <NewItemField
                value={item}
                onChangeText={setItem}
                onSubmit={addItem}
                placeholder={t('New item')}
                accessibilityLabel={t('New item')}
                submitLabel={t('Add')}
                maxLength={TEXT_LIMITS.check.text}
                keepKeyboard
                autoFocus
                style={styles.newItem}
              />
            </>
          ) : (
            <TextField kind="prose" multiline value={body} onChangeText={setBody} placeholder={t('Note')} accessibilityLabel={t('Note')} maxLength={TEXT_LIMITS.note.body} autoFocus={photos.length === 0} />
          )}
          {/* What it wears, as at the foot of its editor. */}
          {shownLabel ? (
            <View style={styles.chips}>
              <View style={[styles.chip, CHIP, { borderColor: theme.color.outline }]} accessibilityLabel={t('Label {name}', { name: shownLabel.name })}>
                <LabelMark name={shownLabel.name} color={shownLabel.color} />
              </View>
            </View>
          ) : null}
        </SheetScroll>
        <FormFoot>
          <Button label={t('Save')} icon="check" disabled={!holds} onPress={save} />
        </FormFoot>
      </Sheet>
      {unsaved.dialog}
    </>
  );
}

function photoWidth(photo: MediaFile): number {
  const ratio = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 1;
  return Math.round(PHOTO_HEIGHT * Math.min(4 / 3, Math.max(3 / 4, ratio)));
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingHorizontal: SHEET_INSET, paddingBottom: 8 },
  flex: { flex: 1 },
  photoStrip: { marginHorizontal: -SHEET_INSET },
  photos: { gap: 8, paddingHorizontal: SHEET_INSET },
  photo: { height: PHOTO_HEIGHT, borderWidth: 1, overflow: 'hidden' },
  // On the new item's columns: the box in its glyph slot, the words on its words.
  item: { flexDirection: 'row', alignItems: 'center', gap: 19, minHeight: 40, paddingLeft: 3 },
  newItem: { marginHorizontal: -SHEET_INSET },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
