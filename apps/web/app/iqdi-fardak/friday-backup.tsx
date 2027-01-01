'use client';

import { useEffect, useState } from 'react';
import { Localized, useLanguage } from '@/components/language';
import { translate } from '@/lib/i18n';
import styles from './tracker.module.css';
import { FridayReview } from './friday-review';

export const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const backupReminderKey = 'prayertime-backup-reminder-v1';
const api = process.env.NEXT_PUBLIC_PRAYER_PUSH_URL?.replace(/\/$/, '');

export function FridayBackup({
  counts,
  ready,
  restore,
}: {
  counts: number[];
  ready: boolean;
  restore: (counts: number[]) => boolean;
}) {
  const { language } = useLanguage();
  const [legacyReview, setLegacyReview] = useState(false);
  const [capability, setCapability] = useState('');
  const [setup, setSetup] = useState<{
    worker: ServiceWorkerRegistration;
    key: Uint8Array<ArrayBuffer>;
  }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [supported, setSupported] = useState(false);

  useEffect(() => {
    const stop = new URLSearchParams(location.hash.slice(1)).has('stop');
    try {
      const saved = localStorage.getItem(backupReminderKey);
      if (saved && /^[a-f0-9]{64}$/.test(saved)) setCapability(saved);
      setLegacyReview(
        stop || Boolean(localStorage.getItem('prayertime-friday-v1')),
      );
    } catch {
      setLegacyReview(stop);
    }
    const available =
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;
    setSupported(available);
    if (!available || !api || process.env.NODE_ENV !== 'production') return;
    const controller = new AbortController();
    void Promise.all([
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then(() => navigator.serviceWorker.ready),
      fetch(api + '/config', {
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(10000),
        ]),
      }),
    ])
      .then(async ([worker, response]) => {
        if (!response.ok) throw new Error();
        const { publicKey } = (await response.json()) as {
          publicKey?: unknown;
        };
        if (typeof publicKey !== 'string') throw new Error();
        const key = Uint8Array.from(
          atob(publicKey.replaceAll('-', '+').replaceAll('_', '/')),
          (c) => c.charCodeAt(0),
        );
        if (!controller.signal.aborted) setSetup({ worker, key });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setNotice('Could not connect to the reminder service.');
      });
    return () => controller.abort();
  }, []);

  async function toggle() {
    if (!api || busy) return;
    setBusy(true);
    setNotice('');
    try {
      if (capability) {
        const response = await fetch(api + '/backup-reminder', {
          method: 'DELETE',
          headers: { Authorization: 'Bearer ' + capability },
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error();
        localStorage.removeItem(backupReminderKey);
        setCapability('');
      } else if (setup) {
        const key = Array.from(
          crypto.getRandomValues(new Uint8Array(32)),
          (byte) => byte.toString(16).padStart(2, '0'),
        ).join('');
        const subscription = await setup.worker.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: setup.key,
        });
        localStorage.setItem(backupReminderKey, key);
        try {
          const response = await fetch(api + '/backup-reminder', {
            method: 'PUT',
            headers: {
              Authorization: 'Bearer ' + key,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              subscription,
              language,
              timezone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) throw new Error();
          setCapability(key);
        } catch {
          // Keep the key so the user can disable a request accepted before a timeout.
          setCapability(key);
          throw new Error();
        }
      }
    } catch {
      setNotice(
        'Could not confirm the reminder change. Check your connection and notification permission.',
      );
    } finally {
      setBusy(false);
    }
  }

  function report() {
    const now = new Date();
    const date = new Intl.DateTimeFormat('sv-SE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const text = [
      'PrayerTime missed prayers · ' + date,
      ...prayers.map((name, index) => name + ': ' + counts[index]),
      'Total: ' + counts.reduce((total, count) => total + count, 0),
    ].join('\n');
    return { date, text };
  }

  async function share() {
    const { text } = report();
    const title = translate('Missed prayers backup', language);
    if (navigator.share) {
      try {
        await navigator.share({ title, text });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
      }
    }
    location.href =
      'mailto:?subject=' +
      encodeURIComponent(title) +
      '&body=' +
      encodeURIComponent(text);
  }

  function download() {
    const { date, text } = report();
    const url = URL.createObjectURL(
      new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }),
    );
    const anchor = document.createElement('a');
    anchor.download = 'prayertime-backup-' + date + '.txt';
    anchor.href = url;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function importFile(file?: File) {
    if (!file) return;
    try {
      if (file.size > 4096) throw new Error();
      const lines = (await file.text()).trim().split(/\r?\n/);
      if (
        lines.length !== 7 ||
        !/^PrayerTime missed prayers · \d{4}-\d{2}-\d{2}$/.test(lines[0])
      )
        throw new Error();
      const values = prayers.map((name, index) => {
        const line = new RegExp('^' + name + ': (\\d+)$').exec(
          lines[index + 1],
        );
        if (!line || !Number.isSafeInteger(Number(line[1]))) throw new Error();
        return Number(line[1]);
      });
      if (
        lines[6] !==
        'Total: ' + values.reduce((total, value) => total + value, 0)
      )
        throw new Error();
      setNotice('');
      if (
        window.confirm(
          translate('Replace all five counts with this backup?', language),
        )
      )
        restore(values);
    } catch {
      setNotice('Choose a valid PrayerTime backup file.');
    }
  }

  return (
    <Localized>
      <section id="friday-backup" className={styles.review}>
        <h2>Missed prayers backup</h2>
        <p>
          Share the report by email or save a copy outside PrayerTime. Each copy
          contains your current counts.
        </p>
        <div className={styles.backupActions}>
          <button disabled={!ready} type="button" onClick={() => void share()}>
            Share report
          </button>
          <button disabled={!ready} type="button" onClick={download}>
            Download backup
          </button>
        </div>
        <label>
          Restore from backup
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              void importFile(file);
            }}
          />
        </label>
        <p>
          Get a push reminder on Fridays at 09:00 in the time zone where you
          enable it.
        </p>
        {supported && api ? (
          <button
            type="button"
            disabled={busy || (!setup && !capability)}
            onClick={() => void toggle()}
          >
            {capability
              ? 'Turn off Friday reminders'
              : 'Enable Friday reminders'}
          </button>
        ) : (
          <p>
            Push reminders require a supported browser. On iPhone, open
            PrayerTime from your Home Screen.
          </p>
        )}
        <output>{notice}</output>
      </section>
      {legacyReview && <FridayReview counts={counts} />}
    </Localized>
  );
}
