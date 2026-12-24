// قراءة المستندات على السيرفر نفسه (tesseract.js) — الصورة لا تُحفظ ولا تخرج من السيرفر لأي جهة.
// مقفولة افتراضياً: تحتاج موافقة مدير النظام من الإعدادات (استثناء من قاعدة عدم قراءة المستندات المرفوعة).
import "server-only";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { baseDb } from "./db";
import { type OcrKind, parseOcrText } from "./ocr-parse";

export type OcrSettings = { enabled: boolean; approvedBy?: string; approvedAt?: string };
const KEY = "ocr-settings";

export async function ocrSettings(): Promise<OcrSettings> {
  const m = await baseDb.appMeta.findUnique({ where: { key: KEY } });
  try { return { enabled: false, ...(m ? JSON.parse(m.value) : {}) }; } catch { return { enabled: false }; }
}
export async function saveOcrSettings(s: OcrSettings) {
  const value = JSON.stringify(s);
  await baseDb.appMeta.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

// ملفات اللغة من الحزم المحلية تُجمع في مجلد مؤقت واحد (بدون أي تنزيل من الإنترنت)
let langDir: Promise<string> | null = null;
function prepareLangs() {
  langDir ??= (async () => {
    const dir = path.join(os.tmpdir(), "ngt-ocr-lang");
    await fs.mkdir(dir, { recursive: true });
    for (const l of ["ara", "eng"]) {
      const src = path.join(process.cwd(), "node_modules", "@tesseract.js-data", l, "4.0.0_best_int", `${l}.traineddata.gz`);
      const dst = path.join(dir, `${l}.traineddata.gz`);
      await fs.access(dst).catch(() => fs.copyFile(src, dst));
    }
    return dir;
  })();
  langDir.catch(() => { langDir = null; });
  return langDir;
}

// طابور: صورة واحدة في كل مرة حتى لا تُستهلك ذاكرة السيرفر
let queue: Promise<unknown> = Promise.resolve();

export async function readDocument(image: Buffer, kind: OcrKind) {
  const job = queue.then(async () => {
    const dir = await prepareLangs();
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker(["ara", "eng"], 1, { langPath: dir, cachePath: dir, gzip: true, cacheMethod: "none", logger: () => {} });
    try {
      const timer = new Promise<never>((_, rej) => setTimeout(() => rej(new Error("انتهت مهلة القراءة")), 60_000));
      const { data } = await Promise.race([worker.recognize(image), timer]);
      return parseOcrText(data.text ?? "", kind);
    } finally {
      await worker.terminate().catch(() => {});
    }
  });
  queue = job.catch(() => {});
  return job;
}
