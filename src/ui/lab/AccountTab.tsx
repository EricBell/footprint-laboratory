/** Balance and commission, and the backup file. Only reset, import and wipe ask. */
import { useState, type ChangeEvent } from 'react';
import { formatMoney } from '../../chart';
import { useTradingStore } from '../../state';
import { dollars } from './levels';

export function AccountTab() {
  const { startingBalance, commission, live, reset, setCommission, ...store } = useTradingStore();
  const [balance, setBalance] = useState(String(startingBalance / 100));
  const [fee, setFee] = useState((commission / 100).toFixed(2));
  const [message, setMessage] = useState<string | null>(null);
  const amount = dollars(balance);

  const download = async () => {
    const url = URL.createObjectURL(
      new Blob([await store.exportData()], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `footprint-lab-backup.json`;
    link.click();
    URL.revokeObjectURL(url);
  };
  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !window.confirm('Replace the account, trades and settings with this backup?')) {
      return;
    }
    try {
      await store.importData(await file.text());
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="account">
      <div className="fields">
        <label>
          Starting balance ($)
          <input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={live || amount === undefined}
          onClick={() => {
            const value = Math.round((amount as number) * 100);
            if (
              window.confirm(
                `Start over with ${formatMoney(value)}? Trade and session history are erased.`,
              )
            ) {
              reset(value);
            }
          }}
        >
          Reset
        </button>
      </div>
      <div className="fields">
        <label>
          Commission per contract ($)
          <input
            inputMode="decimal"
            value={fee}
            onChange={(e) => {
              setFee(e.target.value);
              const value = dollars(e.target.value);
              if (value !== undefined) setCommission(Math.round(value * 100));
            }}
          />
        </label>
      </div>
      <div className="fields">
        <button type="button" onClick={() => void download()}>
          Export backup
        </button>
        <label className="file">
          Import backup
          <input type="file" accept="application/json" disabled={live} onChange={load} />
        </label>
        <button
          type="button"
          disabled={live}
          onClick={async () => {
            if (!window.confirm('Erase the account, trades, history and settings?')) return;
            await store.wipe();
            window.location.reload();
          }}
        >
          Wipe everything
        </button>
      </div>
      {live && <p>Stop the session to reset, import or wipe.</p>}
      {message && <p className="error">{message}</p>}
    </div>
  );
}
