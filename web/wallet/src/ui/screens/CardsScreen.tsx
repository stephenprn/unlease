/**
 * « Cartes », Wallet's home: the vault's first run on a server that has none; else, as Google Wallet
 * lays its passes out, the tickets of today on top (« Aujourd'hui »), the next ones (« À venir »), then
 * the cards, the shape of the cards themselves, the emergency card at the head, favourites, then the
 * most used lately (as Catima orders them). What is over (a ticket past, a coupon used, a card
 * expired) waits in « Archives » at the foot, folded. A card opens at the till. Locked here (cards not
 * kept open in this browser), they lie under the frost. A search shows what matches across the wallet.
 */
import { useMemo, useState } from 'react';

import { t } from '@unlease/core/i18n';
import { plural } from '@unlease/core/services/format';
import { today as todayOf } from '@unlease/calendar/services/time';
import type { WalletItem } from '@unlease/wallet/models/item';
import { planCards } from '@unlease/wallet/services/passes';

import { useMinute } from '@shared/app/hooks/useMinute';
import { Button } from '@shared/ui/components/Button';
import { EmptyState } from '@shared/ui/components/EmptyState';
import { liveItems, useWalletStore } from '../../app/store/library';
import { useVaultStatus, useVaultStore } from '../../app/store/vault';
import { Frost } from '../features/Frost';
import { ItemRow } from '../features/ItemRow';
import { openNew } from '../features/open';
import { SearchResults, useSearchQuery } from '../features/SearchResults';
import { CardTile } from '../features/Tiles';
import { KitStep, VaultIntro } from '../features/vault/VaultIntro';
import styles from '../wallet.module.css';

function Tiles({ items, today, label, heading }: { items: readonly WalletItem[]; today: string; label: string; heading: boolean }) {
  if (items.length === 0) return null;
  return (
    <section className={styles.cardsPart} aria-label={label}>
      {heading ? <h2 className={`${styles.sectionTitle} t-section`}>{label}</h2> : null}
      <ul className={styles.tiles}>
        {items.map(card => (
          <CardTile key={card.id} item={card} today={today} />
        ))}
      </ul>
    </section>
  );
}

export function CardsScreen() {
  const status = useVaultStatus();
  const pendingKit = useVaultStore(s => s.pendingKit);
  const now = useMinute();
  const query = useSearchQuery();
  const items = useWalletStore(state => state.items);
  const plan = useMemo(() => planCards(liveItems(items), now), [items, now]);
  const [archive, setArchive] = useState(false);
  const today = todayOf(now);
  const passes = plan.today.length + plan.upcoming.length > 0;

  return (
    <div className={styles.screen}>
      <h1 className="sr-only">{t('Cards')}</h1>
      {pendingKit ? (
        <KitStep />
      ) : status === 'none' ? (
        <VaultIntro />
      ) : status === 'locked' ? (
        <Frost tier="cards" what={t('Your cards open with the vault’s passphrase.')} />
      ) : query ? (
        <SearchResults query={query} />
      ) : passes || plan.cards.length > 0 || plan.archived.length > 0 ? (
        <>
          <Tiles items={plan.today} today={today} label={t('Today')} heading />
          <Tiles items={plan.upcoming} today={today} label={t('Coming up')} heading />
          <Tiles items={plan.cards} today={today} label={t('Cards')} heading={passes} />
          {plan.archived.length > 0 ? (
            <section className={styles.cardsPart} aria-label={t('Archive [place]')}>
              <Button kind="text" icon={archive ? 'chevronDown' : 'archive'} className={styles.archiveToggle} aria-expanded={archive} onClick={() => setArchive(!archive)}>
                {t('Archive · {count}', { count: plural(plan.archived.length, 'item [wallet]', 'items [wallet]') })}
              </Button>
              {archive ? (
                <>
                  <p className="t-meta">{t('Past tickets, used coupons and expired cards: kept and found by search, out of the way.')}</p>
                  <ul className={styles.rows}>
                    {plan.archived.map(item => (
                      <ItemRow key={item.id} item={item} today={today} />
                    ))}
                  </ul>
                </>
              ) : null}
            </section>
          ) : null}
        </>
      ) : (
        <EmptyState scene="cards" title={t('No cards yet')} text={t('Your loyalty cards, gift cards, coupons and tickets, and the card to show in an emergency, ready at the till and the gate.')}>
          <Button kind="tonal" icon="plus" onClick={() => openNew('card')}>
            {t('Add a card')}
          </Button>
        </EmptyState>
      )}
    </div>
  );
}
