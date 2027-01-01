'use client';

import { useEffect, useState, type SubmitEvent } from 'react';
import { Localized, useLanguage } from '@/components/language';
import { FridayBackup, prayers } from './friday-backup';
import { translate, localeFor } from '@/lib/i18n';
import styles from './tracker.module.css';

const units = ['Years', 'Months', 'Days'];
const key = 'iqdi-fardak-v1';

const empty = () => prayers.map(() => 0);

function readCounts() {
  const raw = localStorage.getItem(key);
  if (raw === null) return empty();
  const values = JSON.parse(raw);
  if (
    Array.isArray(values) &&
    values.length === prayers.length &&
    values.every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    return values as number[];
  throw new Error('Invalid counts');
}

export default function PrayerTracker() {
  const { language } = useLanguage();
  const number = new Intl.NumberFormat(
    language === 'ar' ? 'ar-EG' : localeFor(language),
  );
  const [counts, setCounts] = useState(empty);
  const [ready, setReady] = useState(false);
  const [blank, setBlank] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    function refresh() {
      try {
        setCounts(readCounts());
        setReady(true);
      } catch {
        setReady(false);
        setNotice('Could not load your saved counts.');
      }
    }
    refresh();
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) refresh();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function adjust(index: number, value: number, replace = false) {
    try {
      const next = readCounts().map((n, i) =>
        index === -1 || i === index
          ? replace
            ? value
            : Math.max(0, n + value)
          : n,
      );
      if (next.some((n) => !Number.isSafeInteger(n) || n < 0)) {
        setNotice('Enter a valid whole number.');
        return false;
      }
      return saveCounts(next);
    } catch {
      setNotice('Could not save on this device.');
      return false;
    }
  }

  function saveCounts(next: number[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setCounts(next);
      setReady(true);
      setNotice('Counts updated.');
      return true;
    } catch {
      setNotice('Could not save on this device.');
      return false;
    }
  }

  function applyDuration(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const replace =
      (event.nativeEvent.submitter as HTMLButtonElement | null)?.value ===
      'replace';
    const values = units.map((unit) => data.get(unit));
    const [years, months, days] = values.map(Number);
    const duration = years * 365 + months * 30 + days;
    if ((!replace && !duration) || !values.some(Boolean)) {
      setNotice(
        replace
          ? 'Enter a period to overwrite the count.'
          : 'Enter a period greater than zero.',
      );
      return;
    }
    if (
      replace &&
      !window.confirm(
        translate('Overwrite the counts for the selected prayers?', language),
      )
    )
      return;
    if (!adjust(Number(data.get('prayer')), duration, replace)) return;
    form.querySelectorAll('input').forEach((input) => {
      input.value = '';
    });
  }

  return (
    <Localized>
      <main className={styles.page}>
        <header>
          <h1>Missed prayers</h1>
          <a href="/">Back to prayer times</a>
        </header>
        <section className={styles.total}>
          <h2>Total prayers remaining</h2>
          <strong>{number.format(counts.reduce((a, b) => a + b, 0))}</strong>
        </section>
        <div className={styles.grid}>
          <section>
            <h2>My prayers</h2>
            <p>Tap − after making up a prayer, or + to add one.</p>
            {prayers.map((name, i) => (
              <div key={name} className={styles.row}>
                <b>{name}</b>
                <button
                  disabled={!ready || !counts[i]}
                  onClick={() => adjust(i, -1)}
                  aria-label={`Mark ${name} as made up`}
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  disabled={!ready}
                  aria-label={name}
                  value={blank === i ? '' : counts[i]}
                  onBlur={() => setBlank(null)}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => {
                    const field = event.currentTarget;
                    if (field.value === '' && !field.validity.badInput) {
                      setBlank(i);
                      return;
                    }
                    setBlank(null);
                    adjust(i, field.valueAsNumber, true);
                  }}
                />
                <button
                  disabled={!ready}
                  onClick={() => adjust(i, 1)}
                  aria-label={`Add one ${name} prayer`}
                >
                  +
                </button>
                <button
                  type="button"
                  disabled={!ready || !counts[i]}
                  aria-label={`Reset ${name} to zero`}
                  onClick={() => {
                    if (
                      window.confirm(
                        translate(`Reset ${name} to zero?`, language),
                      )
                    ) {
                      adjust(i, 0, true);
                    }
                  }}
                >
                  0
                </button>
              </div>
            ))}
            <button
              type="button"
              disabled={!ready || !counts.some(Boolean)}
              onClick={() => {
                if (
                  window.confirm(
                    translate('Reset all five counts to zero?', language),
                  )
                )
                  adjust(-1, 0, true);
              }}
            >
              Reset all to zero
            </button>
          </section>
          <form onSubmit={applyDuration}>
            <h2>Adjust by period</h2>
            <label>
              Prayer
              <select name="prayer">
                <option value="-1">All five prayers</option>
                {prayers.map((name, i) => (
                  <option key={name} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.units}>
              {units.map((unit) => (
                <label key={unit}>
                  {unit}
                  <input
                    name={unit}
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="99999"
                    step="1"
                    placeholder={number.format(0)}
                  />
                </label>
              ))}
            </div>
            <p>The estimate uses 365 days per year and 30 days per month.</p>
            <button disabled={!ready} type="submit">
              Add to total
            </button>
            <button
              className={styles.overwrite}
              disabled={!ready}
              type="submit"
              value="replace"
            >
              Overwrite total
            </button>
          </form>
        </div>
        <output>{notice}</output>
        <small>Your counts are saved in this browser on this device.</small>
        <FridayBackup counts={counts} ready={ready} restore={saveCounts} />
      </main>
    </Localized>
  );
}
