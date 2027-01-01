import { DurableObject } from "cloudflare:workers";
import { change, mail, nextFriday, reviewText } from "./review.js";

export class FridayReviews extends DurableObject {
  change(data) {
    return this.ctx.blockConcurrencyWhile(() => change(this.ctx.storage, this.env, data));
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      const store = this.ctx.storage;
      const record = await store.get("review");
      if (!record) return;
      const now = Date.now();
      if (!record.counts) {
        if (now >= record.last + 3600000) await store.deleteAll();
        else await store.setAlarm(record.last + 3600000);
        return;
      }
      if (now < record.due) return store.setAlarm(record.due);
      if (now - record.due < 6 * 3600000) {
        try {
          await mail(
            this.env,
            record.email,
            reviewText(record, this.env.APP_ORIGIN),
            record.token + "-" + record.due,
          );
        } catch {
          await store.setAlarm(now + 900000);
          return;
        }
      }
      record.due = nextFriday(now, record.zone);
      await store.put("review", record);
      await store.setAlarm(record.due);
    });
  }
}
