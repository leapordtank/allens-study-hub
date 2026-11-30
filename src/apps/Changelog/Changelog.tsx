import type { ReactElement } from 'react';
import { CHANGELOG } from '../../changelog';

export function Changelog(): ReactElement {
  return (
    <div className="winbody winbody--pad" data-testid="changelog">
      <h2 style={{ margin: '0 0 6px', fontSize: '1.1em' }}>
        Allen&apos;s Study Hub <span data-testid="changelog-current">v{__APP_VERSION__}</span>
      </h2>
      {CHANGELOG.map((r) => (
        <section key={r.version} style={{ marginBottom: 12 }}>
          <strong>
            v{r.version} <span className="muted">· {r.date}</span>
          </strong>
          <ul style={{ margin: '2px 0 0', paddingLeft: 20 }}>
            {r.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
