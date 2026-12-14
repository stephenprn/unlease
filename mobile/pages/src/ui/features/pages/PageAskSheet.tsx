/**
 * "Demander à Claude" on the pages (phone): a conversation about a page, its sub-pages, or every
 * page, answered from them, each claim marked with the sources it rests on; a source opens its page
 * at the block (the sheet closes, the conversation is kept). Shown only when the Administration turns
 * the questions on. The web's `AskPanel`.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { GEOMETRY } from '@unlease/design/palette';
import { SHAPES } from '@unlease/design/shapes';
import { t, tc } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { answerCopy, answerLayout, askStarters, askTitle, askWords, citationNumbers, isPrivatePage, keptUnder, pagePath, quoteText, type AnswerSegment } from '@unlease/pages/services/pagesAsk';
import { askCost, PAGES_ASK_LIMITS, type PageScope, type PagesAskResponse } from '@unlease/pages/sync/pagesAsk';
import { PAGES_REACH_CHARS, type ClaudeModel, type PagesAskSettings } from '@unlease/core/sync/settings';
import { siteDomain } from '@unlease/core/services/url';
import {
  addAnswerToPage,
  askableSubPages,
  askPages,
  askPreview,
  cancelAsk,
  clearAskThread,
  closePagesAsk,
  retryAsk,
  setAskScope,
  setAskWeb,
  usePagesAskSettings,
  usePagesAskStore,
  type AskThread,
  type AskTurn,
} from '@app/pagesAsk';
import { useLibraryStore } from '@app/store/libraryStore';
import { setPagePrivate } from '@app/store/pages';
import { useShareFor } from '@shared/app/sharing';
import { selectModel, useSettingsStore } from '@shared/app/store/settingsStore';
import { showSnack } from '@shared/app/store/uiStore';
import { copyText } from '@shared/platform/clipboard';

import { AppText, Button, footEdge, Icon, IconButton, Organic, Segmented, Sheet, SHEET_INSET, SheetScroll, SwitchMark, Tappable, TextField } from '@shared/ui/components';
import { corners } from '@shared/ui/theme/shape';
import { useTheme, useThemedStyles } from '@shared/ui/theme/ThemeProvider';
import type { Theme } from '@shared/ui/theme/theme';
import { formatUsd } from '@shared/ui/features/settings/money';
import { ReadingTrack } from '@shared/ui/components/ReadingTrack';

const EMPTY: AskThread = { scope: 'page', web: false, turns: [] };

const openUrl = (url: string) => Linking.openURL(url).catch(() => showSnack(t('Couldn’t open this link'), undefined, { tone: 'error' }));

/** Mounted at the page screen's root: open while the conversation is this page's. */
export function PageAskSheet({ pageId, onCite }: { pageId: string; onCite: (pageId: string, blockId: string | null) => void }) {
  const settings = usePagesAskSettings();
  const open = usePagesAskStore(s => s.open === pageId);
  return (
    <Sheet visible={open && settings !== null} onDismiss={closePagesAsk} title={t('Ask Claude')} tall>
      {open && settings ? <AskBody pageId={pageId} settings={settings} onCite={onCite} /> : null}
    </Sheet>
  );
}

function ScopeFacts({ pageId, scope, settings, model, web }: { pageId: string; scope: PageScope; settings: PagesAskSettings; model: ClaudeModel; web: boolean }) {
  const library = useLibraryStore(s => s);
  const preview = useMemo(() => askPreview(library, pageId, scope, settings), [library, pageId, scope, settings]);
  const reach = PAGES_REACH_CHARS[settings.reach];
  const lines: string[] = [];
  if (scope === 'all') {
    lines.push(t('Claude reads the pages closest to your question, up to about {words} words ({cost} at most).', { words: askWords(reach), cost: formatUsd(askCost(reach, model, web)) }));
  } else {
    const words = askWords(preview.chars);
    const cost = formatUsd(askCost(preview.chars, model, web));
    const others = preview.pages.length - 1;
    lines.push(
      scope === 'tree' && others > 0
        ? t('Claude reads this page and {pages}: about {words} words ({cost} at most).', { pages: plural(others, 'sub-page', 'sub-pages'), words, cost })
        : t('Claude reads this page: about {words} words ({cost} at most).', { words, cost }),
    );
    if (preview.cut > 0) lines.push(t('Too long for one question: {pages} out.', { pages: plural(preview.cut, 'page left', 'pages left') }));
  }
  const kept = scope === 'all' ? 0 : keptUnder(library, pageId);
  if (kept > 0) lines.push(t('{pages} away from Claude.', { pages: plural(kept, 'page kept', 'pages kept') }));
  return (
    <>
      {lines.map(line => (
        <AppText key={line} variant="meta">
          {line}
        </AppText>
      ))}
    </>
  );
}

function AskBody({ pageId, settings, onCite }: { pageId: string; settings: PagesAskSettings; onCite: (pageId: string, blockId: string | null) => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const thread = usePagesAskStore(s => s.threads[pageId]) ?? EMPTY;
  const title = useLibraryStore(s => askTitle(s.blocks[pageId]));
  const subCount = useLibraryStore(s => askableSubPages(s, pageId));
  const kept = useLibraryStore(s => isPrivatePage(s.blocks, pageId));
  const ownKept = useLibraryStore(s => s.blocks[pageId]?.private === true);
  // Shared with this person to view: what Claude may read of it is its owner's to say.
  const viewing = useShareFor({ type: 'block', id: pageId })?.role === 'viewer';
  const model = useSettingsStore(selectModel);
  const [draft, setDraft] = useState('');
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pending = thread.turns.some(turn => turn.answer === null && turn.error === null);
  const scope: PageScope = thread.scope === 'all' && !settings.everywhere ? 'page' : thread.scope === 'tree' && subCount === 0 ? 'page' : thread.scope;
  const web = thread.web && settings.web;
  const options = [
    { value: 'page' as const, label: t('This page') },
    ...(subCount > 0 ? [{ value: 'tree' as const, label: t('Sub-pages') }] : []),
    ...(settings.everywhere ? [{ value: 'all' as const, label: tc('pages', 'All') }] : []),
  ];

  const send = (question: string): void => {
    const asked = question.trim();
    if (!asked || pending) return;
    setDraft('');
    void askPages(pageId, asked);
  };
  const cite = (answer: PagesAskResponse, index: number): void => {
    const citation = answer.citations[index];
    if (citation) onCite(citation.pageId, citation.blockIds[0] ?? null);
  };

  if (kept) {
    return (
      <View style={styles.private}>
        <Icon name="eyeOff" size={24} color={theme.color.inkMuted} />
        <AppText variant="body">{ownKept ? t('This page is kept away from Claude: neither it nor its sub-pages are sent.') : t('A page above this one keeps it away from Claude: nothing of it is sent.')}</AppText>
        {ownKept && !viewing ? <Button kind="tonal" icon="eye" label={t('Show to Claude')} onPress={() => setPagePrivate(pageId, false)} /> : null}
      </View>
    );
  }

  return (
    <View style={styles.body}>
      <View style={styles.scope}>
        <View style={styles.aboutRow}>
          <AppText variant="meta" numberOfLines={1} style={styles.flex}>
            {t('About “{page}”', { page: title })}
          </AppText>
          {thread.turns.length > 0 ? <Button kind="text" icon="broom" label={t('New conversation')} onPress={() => clearAskThread(pageId)} /> : null}
        </View>
        {options.length > 1 ? <Segmented<PageScope> options={options} value={scope} onChange={next => setAskScope(pageId, next)} /> : null}
        <ScopeFacts pageId={pageId} scope={scope} settings={settings} model={model} web={web} />
      </View>

      <SheetScroll ref={scroll} style={styles.thread} contentContainerStyle={styles.threadContent} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {thread.turns.length === 0 ? (
          <View role="group" accessibilityLabel={t('Questions to start with')} style={styles.starters}>
            <AppText variant="meta">{t('Claude answers from your pages and cites the passages.')}</AppText>
            {askStarters(scope).map(starter => (
              <Tappable key={starter} onPress={() => send(starter)} accessibilityLabel={starter} style={styles.starter}>
                <AppText variant="label">{starter}</AppText>
              </Tappable>
            ))}
          </View>
        ) : (
          thread.turns.map(turn => <Turn key={turn.id} pageId={pageId} turn={turn} onCite={cite} />)
        )}
      </SheetScroll>

      <View style={styles.composer}>
        <View style={styles.composeRow}>
          <View style={styles.flex}>
            <TextField
              accessibilityLabel={t('Your question')}
              kind="prose"
              value={draft}
              onChangeText={setDraft}
              placeholder={thread.turns.length > 0 ? t('Another question…') : scope === 'page' ? t('A question about this page') : t('A question about your pages')}
              multiline
              maxLength={PAGES_ASK_LIMITS.question}
              style={styles.field}
            />
          </View>
          <IconButton icon="arrowUp" label={t('Ask')} shape={1} disabled={!draft.trim() || pending} onPress={() => send(draft)} style={styles.send} />
        </View>
        {settings.web ? (
          // The whole row is the switch (the web's): its words name it.
          <Tappable onPress={() => setAskWeb(pageId, !web)} accessibilityRole="switch" accessibilityState={{ checked: web }} accessibilityLabel={t('Search the web too')} style={styles.webRow}>
            <AppText variant="meta" style={styles.flex}>
              {t('Search the web too')}
            </AppText>
            <SwitchMark checked={web} />
          </Tappable>
        ) : null}
      </View>
    </View>
  );
}

function Turn({ pageId, turn, onCite }: { pageId: string; turn: AskTurn; onCite: (answer: PagesAskResponse, index: number) => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.turn}>
      <Organic style={styles.question}>
        <AppText variant="body" selectable>
          {turn.question}
        </AppText>
      </Organic>
      {turn.answer ? (
        <Answer pageId={pageId} turn={turn} answer={turn.answer} onCite={index => onCite(turn.answer!, index)} />
      ) : turn.error !== null ? (
        <View style={styles.failed} accessibilityLiveRegion="polite">
          <AppText variant="body" color={theme.color.danger}>
            {t('Claude could not answer: {reason}', { reason: t(turn.error) })}
          </AppText>
          <Button kind="text" icon="refresh" label={t('Try again')} onPress={() => retryAsk(pageId, turn.id)} />
        </View>
      ) : (
        <View style={styles.waiting} accessibilityLiveRegion="polite">
          <ReadingTrack width={72} />
          <AppText variant="meta" style={styles.flex}>
            {turn.web ? t('Claude is reading {pages} and searching the web…', { pages: plural(turn.read, 'page', 'pages') }) : t('Claude is reading {pages}…', { pages: plural(turn.read, 'page', 'pages') })}
          </AppText>
          <Button kind="text" label={t('Cancel')} onPress={() => cancelAsk(pageId)} />
        </View>
      )}
    </View>
  );
}

function Answer({ pageId, turn, answer, onCite }: { pageId: string; turn: AskTurn; answer: PagesAskResponse; onCite: (index: number) => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(makeStyles);
  const layout = useMemo(() => answerLayout(answer.parts), [answer]);
  const numbers = useMemo(() => [...citationNumbers(answer.parts)].sort((a, b) => a[1] - b[1]), [answer]);
  const blocks = useLibraryStore(s => s.blocks);
  const where = (id: string): string => (blocks[id] && blocks[id]!.deletedAt === null ? pagePath(blocks, id) : t('Deleted page'));
  // A source's mark among the words: its number on the action's wash, pressed to open it.
  const words = (line: readonly AnswerSegment[]) =>
    line.map((segment, part) =>
      'text' in segment ? (
        segment.text
      ) : (
        <AppText key={part} variant="metaStrong" onPress={() => onCite(segment.index)} accessibilityRole="link" accessibilityLabel={t('Source {number}: {page}', { number: segment.cite, page: where(answer.citations[segment.index]?.pageId ?? '') })} style={styles.mark}>
          {` ${segment.cite} `}
        </AppText>
      ),
    );
  const copy = (): void => {
    void copyText(answerCopy(answer, id => askTitle(blocks[id]))).then(done => showSnack(done ? t('Answer copied') : t('Couldn’t copy the answer'), undefined, { tone: done ? 'success' : 'error' }));
  };
  return (
    <View style={styles.answer}>
      {layout.map((runs, at) => (
        <View key={at} style={styles.paragraph}>
          {runs.map((run, row) =>
            run.list ? (
              run.lines.map((line, item) => (
                <View key={`${row}-${item}`} style={styles.item}>
                  <AppText variant="body" accessibilityElementsHidden importantForAccessibility="no">
                    •
                  </AppText>
                  <AppText variant="body" selectable style={styles.flex}>
                    {words(line)}
                  </AppText>
                </View>
              ))
            ) : (
              <AppText key={row} variant="body" selectable>
                {words(run.lines[0]!)}
              </AppText>
            ),
          )}
        </View>
      ))}
      {numbers.length > 0 ? (
        <View accessibilityLabel={t('Sources in your pages')}>
          {numbers.map(([index, cite]) => {
            const citation = answer.citations[index]!;
            return (
              <Tappable key={index} onPress={() => onCite(index)} accessibilityRole="link" accessibilityLabel={t('Source {number}: {page}', { number: cite, page: where(citation.pageId) })} style={styles.source}>
                <View style={styles.slot}>
                  <Organic style={styles.sourceNumber}>
                    <AppText variant="metaStrong" color={theme.color.onActionContainer}>
                      {cite}
                    </AppText>
                  </Organic>
                </View>
                <View style={styles.flex}>
                  <AppText variant="metaStrong" numberOfLines={1}>
                    {where(citation.pageId)}
                  </AppText>
                  {citation.quote ? (
                    <AppText variant="meta" numberOfLines={2}>
                      « {quoteText(citation.quote)} »
                    </AppText>
                  ) : null}
                </View>
              </Tappable>
            );
          })}
        </View>
      ) : null}
      {answer.sources.length > 0 ? (
        <View accessibilityLabel={t('Sources on the web')}>
          {answer.sources.map(source => (
            <Tappable key={source.url} onPress={() => openUrl(source.url)} accessibilityRole="link" accessibilityLabel={source.title} style={styles.source}>
              <View style={styles.slot}>
                <Icon name="external" size={20} color={theme.color.link} />
              </View>
              <View style={styles.flex}>
                <AppText variant="body" numberOfLines={2}>
                  {source.title}
                </AppText>
                <AppText variant="meta" numberOfLines={1}>
                  {siteDomain(source.url)}
                </AppText>
              </View>
            </Tappable>
          ))}
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button kind="text" icon="copy" label={t('Copy')} onPress={copy} />
        <Button
          kind="text"
          icon="pagePlus"
          label={t('Add to the page')}
          onPress={() => {
            if (addAnswerToPage(pageId, turn)) showSnack(t('Answer added at the end of the page'), undefined, { tone: 'success' });
          }}
        />
      </View>
    </View>
  );
}

const makeStyles = (theme: Theme) =>
  StyleSheet.create({
    body: { flexShrink: 1 },
    flex: { flex: 1 },
    // On the sheet's column, its hairline as wide as it (as a form's foot's).
    scope: { gap: 8, marginHorizontal: SHEET_INSET, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.color.hairline },
    aboutRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40, marginTop: -8 },
    thread: { flexShrink: 1 },
    threadContent: { gap: 22, paddingHorizontal: SHEET_INSET, paddingVertical: 16 },
    starters: { gap: 8, alignItems: 'flex-start' },
    // A question to start from, as the link's are drawn: an edged chip on paper.
    starter: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1.5, borderColor: theme.color.outline, backgroundColor: theme.color.paper, ...corners(SHAPES.chip) },
    turn: { gap: 10 },
    // The person's own words, set apart on the field's tone.
    question: { alignSelf: 'flex-end', maxWidth: '88%', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: theme.color.field, ...corners(SHAPES.tab) },
    waiting: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    failed: { gap: 6, alignItems: 'flex-start' },
    answer: { gap: 10 },
    paragraph: { gap: 4 },
    item: { flexDirection: 'row', gap: 10, paddingLeft: 4 },
    mark: { color: theme.color.onActionContainer, backgroundColor: theme.color.actionContainer },
    // A list row's geometry out of the conversation's column: inset 6 from the sheet's own, padded 10, its mark in a 24 slot on the column, the words 16 after it.
    source: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 16, marginHorizontal: 6 - SHEET_INSET, paddingHorizontal: 10, paddingVertical: 6, marginVertical: GEOMETRY.rowGap / 2, ...corners(SHAPES.tab) },
    slot: { minWidth: 24, alignItems: 'center' },
    // Grows with the reader's font size, never cutting its number.
    sourceNumber: { minWidth: 22, minHeight: 22, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.actionContainer, ...corners(SHAPES.detail) },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
    private: { gap: 12, alignItems: 'flex-start', paddingHorizontal: SHEET_INSET, paddingBottom: 16 },
    // A footer under the conversation (its edge across the sheet): the field on the conversation's start, its send pebble ending on its end.
    composer: { gap: 2, paddingHorizontal: SHEET_INSET, paddingTop: 10, ...footEdge(theme) },
    // Its send pebble at the field's foot, centred on its first line.
    composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
    send: { marginBottom: 2 },
    field: { maxHeight: 140 },
    // A list row's geometry out of the composer's column (inset 6 from the sheet's own, padded 10): its words on the column, its switch ending on it.
    webRow: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 48, marginHorizontal: 6 - SHEET_INSET, paddingHorizontal: 10, ...corners(SHAPES.tab) },
  });
