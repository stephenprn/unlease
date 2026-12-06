/** What another app hands Tasks, as the new task's form opens with it; Google Tasks' export read. */
import { readExportText } from '@app/importing';
import { sharedDraft } from '@app/intake';

describe('a share', () => {
  it('takes its first line as the title and the rest as details', () => {
    expect(sharedDraft('Acheter des piles\nAA, pour la télécommande\n', '')).toEqual({ title: 'Acheter des piles', notes: 'AA, pour la télécommande' });
  });

  it('puts a link alone in the details, under the title the sending app gave it', () => {
    expect(sharedDraft(' https://example.org/a ', 'Un article')).toEqual({ title: 'Un article', notes: 'https://example.org/a' });
    expect(sharedDraft('https://example.org/a', '')).toEqual({ title: '', notes: 'https://example.org/a' });
  });

  it('keeps a long first line whole in the details', () => {
    const long = 'x'.repeat(300);
    expect(sharedDraft(long, '')).toEqual({ title: 'x'.repeat(200), notes: long });
  });
});

describe('Google Tasks’ export', () => {
  it('reads Takeout’s Tasks.json, and says when a file is something else', () => {
    const json = JSON.stringify({ kind: 'tasks#taskLists', items: [{ kind: 'tasks#tasks', id: 'l1', title: 'Mes tâches', items: [{ kind: 'tasks#task', id: 't1', title: 'Pain', status: 'needsAction', position: '0001' }] }] });
    const read = readExportText(json);
    expect(read.status).toBe('ok');
    expect(readExportText('{"a":1}')).toEqual({ status: 'error', message: 'Ce fichier ne se lit pas comme un export de Google Tasks.' });
  });
});
