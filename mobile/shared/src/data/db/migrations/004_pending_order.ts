/**
 * Migration 004: beside a pending record, when it became so (`pended`, a count that only grows while
 * anything waits). Changes are sent in the order they were made, as the web sends them, so what
 * holds something (a note, a list, a page) goes before what it holds; without it the rows came out
 * by type then id, a note's lines before their note. A row already waiting keeps no number and
 * goes first, as it would have.
 */
import type { Migration } from './types';

export const migration004: Migration = {
  version: 4,
  name: 'pending records in the order they were written',
  statements: ['ALTER TABLE records ADD COLUMN pended INTEGER', 'CREATE INDEX idx_records_pended ON records (pended, type, id) WHERE pending = 1'],
};
