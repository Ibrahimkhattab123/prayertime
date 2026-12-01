'use client';

import { useEffect, useState, type FormEvent } from 'react';
import styles from './tracker.module.css';

const prayers = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
const units = ['سنوات', 'أشهر', 'أيام'];
const key = 'iqdi-fardak-v1';
const number = new Intl.NumberFormat('ar-EG');
const empty = () => prayers.map(() => 0);

function readCounts() {
  const values = JSON.parse(localStorage.getItem(key) || 'null');
  return Array.isArray(values) && values.length === prayers.length &&
    values.every(n => Number.isSafeInteger(n) && n >= 0) ? values as number[] : empty();
}

export default function PrayerTracker() {
  const [counts, setCounts] = useState(empty);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    document.title = 'اقض فرضك · PrayerTime';
    function refresh() {
      try { setCounts(readCounts()); }
      catch { setNotice('تعذّر تحميل الرصيد المحفوظ.'); }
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
      setNotice('تم تحديث الرصيد.');
    } catch { setNotice('تعذّر الحفظ على هذا الجهاز.'); }
  }

  function addDuration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const [years, months, days] = units.map(unit => Number(data.get(unit)));
    const duration = years * 365 + months * 30 + days;
    if (!duration) { setNotice('أدخل مدة أكبر من صفر.'); return; }
    adjust(Number(data.get('prayer')), duration);
    form.querySelectorAll('input').forEach(input => { input.value = ''; });
  }

  return <main className={styles.page} lang="ar" dir="rtl">
    <header><h1>اقض فرضك</h1><a href="/">العودة إلى مواقيت الصلاة</a></header>
    <section className={styles.total}><h2>إجمالي الصلوات المتبقية</h2>
      <strong>{number.format(counts.reduce((a,b) => a+b, 0))}</strong> صلاة
    </section>
    <div className={styles.grid}><section><h2>صلواتي</h2><p>اضغط على − عند قضاء صلاة، وعلى + لإضافة صلاة.</p>
      {prayers.map((name,i) => <div key={name} className={styles.row}><b>{name}</b>
        <button disabled={!ready || !counts[i]} onClick={() => adjust(i,-1)} aria-label={'قضيت صلاة '+name}>−</button>
        <output>{number.format(counts[i])}</output>
        <button disabled={!ready} onClick={() => adjust(i,1)} aria-label={'إضافة صلاة '+name}>+</button>
      </div>)}</section>
      <form onSubmit={addDuration}><h2>إضافة مدة</h2><label>الصلاة<select name="prayer"><option value="-1">الصلوات الخمس</option>
        {prayers.map((name,i) => <option key={name} value={i}>{name}</option>)}</select></label>
        <div className={styles.units}>{units.map(unit => <label key={unit}>{unit}<input name={unit} type="number" inputMode="numeric" min="0" max="99999" step="1" placeholder="٠" /></label>)}</div>
        <p>الحساب تقريبي على أساس ٣٦٥ يومًا للسنة و٣٠ يومًا للشهر.</p>
        <button disabled={!ready} type="submit">إضافة إلى الرصيد</button>
      </form></div>
    <p role="status">{notice}</p><small>تُحفظ أرصدتك في هذا المتصفح على جهازك.</small>
  </main>;
}
