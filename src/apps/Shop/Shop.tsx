import type { ReactElement } from 'react';
import { Icon } from '../../os/icons';
import * as repo from '../../db/repo';
import { useLive } from '../shared/hooks';
import { buy, SHOP, type ShopItem } from '../../core/rewards';
import { toast } from '../../os/Dialog';

export function Shop(): ReactElement {
  const r = useLive(() => repo.getRewards(), []);
  if (!r) return <div className="winbody winbody--pad">Loading…</div>;
  const owned: Record<ShopItem, number> = { hints: r.hints, superHearts: r.superHearts, freeze: r.freezes, repair: r.repairs };
  return (
    <>
      <div className="winbody winbody--pad">
        <p style={{ marginTop: 0 }}>
          You have <strong data-testid="shop-coins"><Icon name="shop" /> {r.coins}</strong> coins. Earn 1 coin for every question you get right on the first try.
        </p>
        <div className="listview" role="list">
          {(Object.keys(SHOP) as ShopItem[]).map((k) => (
            <div key={k} role="listitem" className="row" style={{ padding: 6, borderBottom: '1px solid var(--rule)', flexWrap: 'nowrap' }}>
              <div className="grow">
                <strong>{SHOP[k].label}</strong> <span className="muted">(you have {owned[k]})</span>
                <div className="muted">{SHOP[k].desc}</div>
              </div>
              <button
                className="btn btn--small"
                disabled={r.coins < SHOP[k].price}
                onClick={async () => {
                  const res = buy(await repo.getRewards(), k);
                  if (res.ok) {
                    await repo.putRewards(res.rewards);
                    toast(`Bought ${SHOP[k].label}.`);
                  }
                }}
              >
                {SHOP[k].price} <Icon name="shop" />
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="statusbar">
        <span>XP: {r.xpTotal}</span>
        <span>Best streak: {r.bestStreak} day{r.bestStreak === 1 ? '' : 's'}</span>
      </div>
    </>
  );
}
