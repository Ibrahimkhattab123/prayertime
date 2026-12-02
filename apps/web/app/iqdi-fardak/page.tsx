'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Localized, useLanguage } from '@/components/language';
import { localeFor } from '@/lib/i18n';
import styles from './tracker.module.css';

const prayers = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
const units = ['Years', 'Months', 'Days'];
const key = 'iqdi-fardak-v1';

const empty = () => prayers.map(() => 0);

function readCounts() {
  const values = JSON.parse(localStorage.getItem(key) || 'null');
  return Array.isArray(values) && values.length === prayers.length &&
    values.every(n => Number.isSafeInteger(n) && n >= 0) ? values as number[] : empty();
}

export default function PrayerTracker() {
  const { language } = useLanguage();
  const number = new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : localeFor(language));
  const [counts, setCounts] = useState(empty);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    function refresh() {
      try { setCounts(readCounts()); }
      catch { setNotice('Could not load your saved counts.'); }
    }
    refresh();
    setReady(true);
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) refresh();
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function adjust(index: number, delta: number) {
    let current = counts;
    try { current = readCounts(); } catch { /* Keep the current session usable. */ }
    const next = current.map((n, i) => index === -1 || i === index ? Math.max(0, n + delta) : n);
    setCounts(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setNotice('Counts updated.');
    } catch { setNotice('Could not save on this device.'); }
  }

  function addDuration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const [years, months, days] = units.map(unit => Number(data.get(unit)));
    const duration = years * 365 + months * 30 + days;
    if (!duration) { setNotice('Enter a period greater than zero.'); return; }
    adjust(Number(data.get('prayer')), duration);
    form.querySelectorAll('input').forEach(input => { input.value = ''; });
  }

  return <Localized><main className={styles.page}>
    <header><h1>Missed prayers</h1><a href="/">Back to prayer times</a></header>
    <section className={styles.total}><h2>Total prayers remaining</h2>
      <strong>{number.format(counts.reduce((a,b) => a+b, 0))}</strong>
    </section>
    <div className={styles.grid}><section><h2>My prayers</h2><p>Tap − after making up a prayer, or + to add one.</p>
      {prayers.map((name,i) => <div key={name} className={styles.row}><b>{name}</b>
        <button disabled={!ready || !counts[i]} onClick={() => adjust(i,-1)} aria-label={`Mark ${name} as made up`}>−</button>
        <output>{number.format(counts[i])}</output>
        <button disabled={!ready} onClick={() => adjust(i,1)} aria-label={`Add one ${name} prayer`}>+</button>
      </div>)}</section>
      <form onSubmit={addDuration}><h2>Add a period</h2><label>Prayer<select name="prayer"><option value="-1">All five prayers</option>
        {prayers.map((name,i) => <option key={name} value={i}>{name}</option>)}</select></label>
        <div className={styles.units}>{units.map(unit => <label key={unit}>{unit}<input name={unit} type="number" inputMode="numeric" min="0" max="99999" step="1" placeholder={number.format(0)} /></label>)}</div>
        <p>The estimate uses 365 days per year and 30 days per month.</p>
        <button disabled={!ready} type="submit">Add to total</button>
      </form></div>
    <p role="status">{notice}</p><small>Your counts are saved in this browser on this device.</small>
  </main></Localized>;
}
