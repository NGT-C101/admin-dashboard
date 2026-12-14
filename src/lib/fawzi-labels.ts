// «اسأل فوزي»: ثوابت مشتركة بين الخادم والواجهة (بلا أي استيراد للخادم)
export type FawziMode = "summary" | "reply" | "gov" | "ask" | "delay" | "precheck";
export const FAWZI_NAME = "اسأل فوزي";
/** إفصاح يُلحق بأي رد للعميل أُعدّ بمساعدة المساعد الذكي */
export const FAWZI_DISCLOSURE = "— أُعدّ هذا الرد بمساعدة الذكاء الاصطناعي وراجعه فريقنا.";
