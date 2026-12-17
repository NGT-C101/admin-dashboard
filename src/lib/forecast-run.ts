import "server-only";
// توقع الإيرادات يومياً: لقطة أول مرة كل شهر (لقياس الدقة)، وتنبيه الإدارة من منتصف الشهر إن قلّ التوقع عن المستهدف
import { monthKey, targetGap } from "./forecast";
import { revenueForecast, saveForecastSnapshot } from "./forecast-server";
import { notify } from "./notifications";
import { execUsers } from "./risk-server";

export async function forecastDaily(today: Date, once: (key: string) => Promise<boolean>) {
  const m = monthKey(today);
  let sent = 0;
  const fc = await revenueForecast(today);
  if (await once(`rev-snap:${m}`)) await saveForecastSnapshot(today, fc);
  const gap = targetGap(fc.months[0].base, fc.months[0].target);
  if (today.getUTCDate() >= 10 && gap?.state === "below" && (await once(`rev-fc:${m}`))) {
    await notify({ to: await execUsers(), kind: "MANAGEMENT", href: "/executive/forecast", title: "توقع إيرادات هذا الشهر أقل من المستهدف", body: `التوقع الأساسي يغطي ${gap.pct}% من مستهدف الإدارات — راجع المكونات والصفقات المفتوحة.` });
    sent++;
  }
  return sent;
}
