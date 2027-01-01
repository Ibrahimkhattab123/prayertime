const day = 86400000;
export function nextFriday(now, timeZone) {
  const format = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  });
  const wall = (ms) => {
    const p = Object.fromEntries(
      format.formatToParts(ms).map(({ type, value }) => [type, Number(value)]),
    );
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  };
  const local = wall(now);
  let target =
    Math.floor(local / day) * day + ((12 - new Date(local).getUTCDay()) % 7) * day + 9 * 3600000;
  if (target <= local) target += 7 * day;
  let utc = target;
  for (let i = 0; i < 3; i++) utc += target - wall(utc);
  return utc;
}

const messages = {
  en: [
    "Confirm your Friday review",
    "Your verification code (15 minutes)",
    "Friday review · Missed prayers",
    "Fajr Dhuhr Asr Maghrib Isha",
    "Remaining",
    "Last sync",
    "Unsubscribe",
  ],
  de: [
    "Freitagsrückblick bestätigen",
    "Dein Bestätigungscode (15 Minuten)",
    "Freitagsrückblick · Gebete nachholen",
    "Fadschr Dhuhr Asr Maghrib Ischa",
    "Ausstehend",
    "Letzte Synchronisierung",
    "Abmelden",
  ],
  ar: [
    "تأكيد ملخص الجمعة",
    "رمز التحقق صالح لمدة ١٥ دقيقة",
    "ملخص الجمعة · اقض فرضك",
    "الفجر الظهر العصر المغرب العشاء",
    "المتبقي",
    "آخر مزامنة",
    "إلغاء الاشتراك",
  ],
};

export function reviewText(record, origin) {
  const { counts, language, updated, zone, stop } = record;
  const [, , subject, names, total, sync, unsubscribe] = messages[language];
  const rows = names.split(" ").map((name, i) => name + "  " + counts[i]);
  const link = origin + "/iqdi-fardak";
  const text = [
    ...rows,
    total + "  " + counts.reduce((sum, n) => sum + n, 0),
    sync + "  " + new Date(updated).toLocaleString(language, { timeZone: zone }),
    link,
    unsubscribe + "  " + link + "#stop=" + stop,
  ].join("\n");
  return { subject, text };
}

export async function reviewRequest(data, env) {
  if (!env.RESEND_API_KEY || !env.REVIEW_FROM) return 503;
  if (!data || typeof data.email !== "string") return 400;
  const email = data.email.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return 400;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
  const id = Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
  return env.REVIEWS.getByName(id).change({ ...data, email, id });
}

export async function mail(env, to, content, key) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify({ from: env.REVIEW_FROM, to: [to], ...content }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Email delivery failed");
}

export async function change(storage, env, data, now = Date.now()) {
  const { action, email, token, counts, zone, language, id } = data;
  if (typeof token !== "string" || !/^[a-f0-9-]{36}$/.test(token)) return 400;
  const record = await storage.get("review");
  if (action === "stop") {
    if (record && (record.token === token || record.stop === id + "." + token)) {
      if (!record.counts) {
        // Keep only the send cooldown when a pending request is cancelled.
        await storage.put("review", {last: record.last});
        return 200;
      }
      await storage.deleteAlarm();
      await storage.deleteAll();
    }
    return 200;
  }
  if (!["en", "de", "ar"].includes(language)) return 400;
  if (action === "start") {
    if (record?.last > now - 3600000) return 429;
    if (record?.counts) return 202;
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
    const [subject, label] = messages[language];
    await storage.put("review", { last: now, code, token, tries: 0 });
    await storage.setAlarm(now + 3600000);
    try {
      await mail(env, email, { subject, text: label + "  " + code }, crypto.randomUUID());
    } catch {
      await storage.deleteAll();
      return 502;
    }
    return 202;
  }
  if (!record || record.token !== token) return 403;
  if (!record.counts && !record.verified) {
    if (action !== "confirm" || record.last + 900000 <= now || record.tries >= 5) return 403;
    if (record.code !== data.code) {
      await storage.put("review", { ...record, tries: record.tries + 1 });
      return 403;
    }
  } else if (action !== "sync" && action !== "confirm") return 400;
  if (action === "confirm") {
    if (record.counts) return 200;
    // No prayer data is submitted until the device has verified the code.
    await storage.put("review", { last: record.last, token, verified: true });
    return 200;
  }
  if (
    !Array.isArray(counts) ||
    counts.length !== 5 ||
    counts.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    typeof zone !== "string"
  )
    return 400;
  let due;
  try {
    due = record.zone === zone ? record.due : nextFriday(now, zone);
  } catch {
    return 400;
  }
  await storage.put("review", {
    email,
    token,
    counts,
    zone,
    language,
    due,
    updated: now,
    stop: record.stop ?? id + "." + crypto.randomUUID(),
  });
  await storage.setAlarm(due);
  return 200;
}
