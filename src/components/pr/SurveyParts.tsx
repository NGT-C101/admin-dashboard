// أجزاء مشتركة لاستبيانات الرضا: الشارة، عرض الإجابات، نموذج الرد الهاتفي، بطاقة المعاملة
import Link from "next/link";
import { AlertTriangle, MessageCircle, Phone, Smile } from "lucide-react";
import type { Survey } from "@prisma/client";
import ActionForm from "@/components/ui/ActionForm";
import Badge from "@/components/ui/Badge";
import { createSurvey, recordPhoneAnswer } from "@/app/(dashboard)/pr/survey-actions";
import { formatDateTime } from "@/lib/format";
import { NPS_QUESTION, QUESTIONS, SCORE_TEXT } from "@/lib/survey-labels";
import { SURVEY_VIEW_LABELS, SURVEY_VIEW_STYLES, scoreColor, surveyNumber, surveyView } from "@/lib/surveys";
import SurveyQuestions from "./SurveyQuestions";

export function SurveyBadge({ s }: { s: Pick<Survey, "status" | "expiresAt"> }) {
  const v = surveyView(s);
  return <Badge className={SURVEY_VIEW_STYLES[v]}>{SURVEY_VIEW_LABELS[v]}</Badge>;
}

export function LowBadge({ s }: { s: Pick<Survey, "low" | "resolvedAt"> }) {
  if (!s.low) return null;
  return s.resolvedAt
    ? <Badge className="bg-sky-50 text-sky-700 ring-sky-200">تقييم منخفض — عولج</Badge>
    : <Badge className="bg-red-600 text-white ring-red-700"><AlertTriangle size={12} className="inline" /> تقييم منخفض — بانتظار المعالجة</Badge>;
}

// الرضا العام بخمس نقاط ملونة
export function ScoreDots({ n }: { n: number | null }) {
  if (n == null) return <span className="text-neutral-400">—</span>;
  return (
    <span className="inline-flex items-center gap-1" aria-label={`${n} من 5`}>
      {[1, 2, 3, 4, 5].map((i) => <span key={i} className="size-2.5 rounded-full" style={{ background: i <= n ? scoreColor(n) : "#e5e1db" }} />)}
      <b className="ms-1 tabular-nums" style={{ color: scoreColor(n) }}>{n}</b>
    </span>
  );
}

export function SurveyAnswers({ s }: { s: Survey }) {
  return (
    <div className="space-y-3 text-sm">
      <ul className="space-y-2">
        {QUESTIONS.map((q) => {
          const v = s[q.key];
          return (
            <li key={q.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2">
              <span>{q.label}</span>
              <span className="flex items-center gap-2"><ScoreDots n={v} />{v != null && <span className="text-xs text-neutral-500">{SCORE_TEXT[v]}</span>}</span>
            </li>
          );
        })}
        <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-neutral-50 px-3 py-2">
          <span>{NPS_QUESTION}</span>
          <b className="tabular-nums" style={{ color: s.nps == null ? undefined : s.nps >= 9 ? "#059669" : s.nps >= 7 ? "#d97706" : "#dc2626" }}>
            {s.nps == null ? "—" : `${s.nps} / 10 — ${s.nps >= 9 ? "مروِّج" : s.nps >= 7 ? "محايد" : "غير مروِّج"}`}
          </b>
        </li>
      </ul>
      {s.comment && <blockquote className="whitespace-pre-line rounded-xl border-s-4 border-gold-500 bg-neutral-50 p-3">«{s.comment}»</blockquote>}
      {s.wantsContact && <p className="font-semibold text-amber-700">يرغب العميل في أن يتواصل معه أحد المسؤولين.</p>}
    </div>
  );
}

export function PhoneAnswerForm({ id }: { id: string }) {
  return (
    <ActionForm action={recordPhoneAnswer} submitLabel="حفظ رد العميل">
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-neutral-600">بعد مكالمة العميل، اختر إجاباته كما ذكرها.</p>
      <SurveyQuestions compact />
    </ActionForm>
  );
}

// بطاقة «رضا العميل» في صفحة المعاملة
export function TxSurveyCard({ txId, survey, canSend, done }: {
  txId: string;
  survey: Survey | null;
  canSend: boolean;
  done: boolean; // المعاملة جاهزة أو مكتملة أو سُلّمت
}) {
  if (!survey && !(canSend && done)) return null;
  return (
    <div className="card p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-semibold"><Smile size={16} /> رضا العميل</h2>
      {!survey ? (
        <ActionForm action={createSurvey} submitLabel="إنشاء رابط استبيان الرضا" className="space-y-2">
          <input type="hidden" name="transactionId" value={txId} />
          <input type="hidden" name="from" value="tx" />
          <p className="text-sm text-neutral-600">رابط قصير يرسل للعميل على واتساب، أو سجّل رده هاتفياً.</p>
        </ActionForm>
      ) : (
        <div className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/pr/surveys/${survey.id}`} className="link" dir="ltr">{surveyNumber(survey.number)}</Link>
            <SurveyBadge s={survey} />
            <LowBadge s={survey} />
          </div>
          {survey.status === "ANSWERED" && (
            <p className="flex items-center gap-2">الرضا العام: <ScoreDots n={survey.overall} /></p>
          )}
          {survey.status === "PENDING" && (
            <>
              <p className="text-xs text-neutral-500">{survey.sentAt ? `أُرسل ${formatDateTime(survey.sentAt)}` : "لم يُرسل بعد"}</p>
              {canSend && (
                <div className="flex flex-wrap gap-2">
                  <a href={`/pr/surveys/${survey.id}/whatsapp`} target="_blank" rel="noopener" className="btn-success !py-1.5 text-xs"><MessageCircle size={14} /> إرسال على واتساب</a>
                  <Link href={`/pr/surveys/${survey.id}#phone`} className="btn-secondary !py-1.5 text-xs"><Phone size={14} /> تسجيل رد هاتفي</Link>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
