'use client';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { Localized, useLanguage } from '@/components/language';
import styles from './tracker.module.css';

const api = process.env.NEXT_PUBLIC_PRAYER_PUSH_URL?.replace(/\/$/, '');
const key = 'prayertime-friday-v1';
type Account = { email: string; token: string; active: boolean };

async function send(body: object) {
  if (!api) throw new Error();
  const response = await fetch(api + '/review', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(String(response.status));
}

export function FridayReview({ counts }: { counts: number[] }) {
  const { language } = useLanguage();
  const [account, setAccount] = useState<Account | null>(null);
  const [stop, setStop] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get('stop') ?? '',
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sync = useRef(Promise.resolve());
  useEffect(() => {
    function load(event?: StorageEvent) {
      if (event && event.key !== key && event.key !== null) return;
      try {
        setAccount(JSON.parse(localStorage.getItem(key) ?? 'null'));
      } catch {}
    }
    load();
    const online = () => setRetry((n) => n + 1);
    window.addEventListener('online', online);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('storage', load);
    };
  }, []);
  useEffect(() => {
    if (!account?.active || stop || busy) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      sync.current = sync.current.then(async () => {
        if (cancelled) return;
        try {
          await send({ ...account, action: 'sync', language, zone, counts });
          if (!cancelled) setNotice('Friday review synced.');
        } catch (error) {
          if (cancelled) return;
          if (error instanceof Error && error.message === '403') {
            localStorage.removeItem(key);
            setAccount(null);
            setNotice('Friday emails are off.');
          } else
            setNotice('Counts saved locally. Reopen this page online to sync.');
        }
      });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [counts, language, account, zone, retry, stop, busy]);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const cancel =
      (event.nativeEvent.submitter as HTMLButtonElement | null)?.name ===
      'cancel';
    const action = stop
      ? 'unsubscribe'
      : !account
        ? 'start'
        : account.active || cancel
          ? 'stop'
          : 'confirm';
    setBusy(true);
    setNotice('');
    try {
      await sync.current;
      if (action === 'unsubscribe' || action === 'stop') {
        await send(
          action === 'stop' ? { ...account, action } : { action, stop },
        );
        if (!stop) {
          localStorage.removeItem(key);
          setAccount(null);
        } else {
          history.replaceState(null, '', location.pathname);
          setStop('');
        }
        setNotice('Friday emails are off.');
      } else if (!account) {
        const pending = {
          email: (data.get('email') as string).trim(),
          token: crypto.randomUUID(),
          active: false,
        };
        localStorage.setItem(key, JSON.stringify(pending));
        try {
          await send({ ...pending, language, action });
        } catch (error) {
          localStorage.removeItem(key);
          throw error;
        }
        setAccount(pending);
      } else {
        await send({ ...account, language, action, code: data.get('code') });
        await send({ ...account, language, action: 'sync', zone, counts });
        const active = { ...account, active: true };
        localStorage.setItem(key, JSON.stringify(active));
        setAccount(active);
      }
    } catch (error) {
      const status = error instanceof Error ? error.message : '';
      setNotice(
        status === '403'
          ? 'Invalid or expired code.'
          : status === '429'
            ? 'Too many attempts. Try again in an hour.'
            : 'Email service unavailable. Try again later.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Localized>
      <form className={styles.review} onSubmit={submit}>
        <h2>Friday review</h2>
        <p>
          Every Friday at 09:00 local time. After verification, your email, time
          zone and latest counts are shared with the reminder service for email
          delivery.
        </p>
        {!api ? (
          <p>Email service unavailable. Try again later.</p>
        ) : stop ? (
          <button disabled={busy} type="submit">
            Unsubscribe from Friday emails
          </button>
        ) : !account ? (
          <>
            <label>
              Email address
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                maxLength={254}
              />
            </label>
            <button disabled={busy} type="submit">
              Send verification code
            </button>
          </>
        ) : account.active ? (
          <>
            <p>Friday emails enabled</p>
            <bdi translate="no">{account.email}</bdi>
            <button type="submit" disabled={busy}>
              Unsubscribe from Friday emails
            </button>
          </>
        ) : (
          <>
            <p>Check your inbox. Enter the code within 15 minutes.</p>
            <label>
              Verification code
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
              />
            </label>
            <button disabled={busy} type="submit">
              Enable Friday emails
            </button>
            <button
              disabled={busy}
              type="submit"
              formNoValidate
              name="cancel"
              value="1"
            >
              Cancel
            </button>
          </>
        )}
        <output>{notice}</output>
      </form>
    </Localized>
  );
}
