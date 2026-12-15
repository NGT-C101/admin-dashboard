import { randomBytes } from "node:crypto";
import Link from "next/link";
import { FolderOpen, Mail, MessageCircleMore, Phone } from "lucide-react";
import { notFound } from "next/navigation";
import { photoUrl } from "@/components/EmployeeAvatar";
import PrintButton from "@/components/PrintButton";
import { requireSection } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { getCompanyProfile } from "@/lib/company";
import { db } from "@/lib/db";
import { initials } from "@/lib/hr";
import { qrSvg, verifyUrl } from "@/lib/letters";
import { reissueCard } from "../../../hr-actions";

export const metadata = { title: "بطاقة الموظف" };

// بطاقة موظف بمقاس البطاقة البنكية (85.6 × 54 مم) بتصميم المالك المعتمد:
// الوجه: لوحة كحلية منحنية بالصورة، والشعار، والقسم، والاسم، والمسمى، والرقم الوظيفي، والحالة، والبريد، والجوال، وزرّا «فتح الملف» و«تواصل»
// الظهر: الشعار، ورمز QR لصفحة التحقق العامة، والرقم الوظيفي

const STATUS: Record<string, [string, string, string]> = {
  // [مذكر، مؤنث، لون]
  ACTIVE: ["نشط", "نشطة", "ok"], ON_LEAVE: ["في إجازة", "في إجازة", "warn"],
  SUSPENDED: ["موقوف", "موقوفة", "bad"], TERMINATED: ["منتهية خدمته", "منتهية خدمتها", "bad"],
};

// رقم الجوال بصيغة دولية للعرض ولرابط واتساب
function intlPhone(v?: string | null) {
  const d = (v ?? "").replace(/\D/g, "");
  if (/^05\d{8}$/.test(d)) return "966" + d.slice(1);
  if (/^9665\d{8}$/.test(d)) return d;
  return d || null;
}
const showPhone = (d: string) => (d.startsWith("966") ? `+966 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8)}` : d);

// الاسم الأول والأخير فقط على البطاقة، مع إبقاء المركّب معاً: «عبد الله»، «أبو بكر»، «آل سعود»، «بن علي»
const JOIN = new Set(["عبد", "أبو", "ابو", "أبا", "ابا", "آل", "ال", "بن", "ابن", "بنت"]);
function shortName(full: string) {
  const w = full.trim().split(/\s+/);
  if (w.length <= 2) return w.join(" ");
  const first = JOIN.has(w[0]) && w.length > 2 ? 2 : 1;
  const last = JOIN.has(w[w.length - 2]) && w.length - 2 >= first ? 2 : 1;
  if (first + last >= w.length) return w.join(" ");
  return [...w.slice(0, first), ...w.slice(-last)].join(" ");
}

export default async function EmployeeCardPage({ params }: { params: Promise<{ id: string }> }) {
  await requireSection("employees", "EDIT");
  const { id } = await params;
  let e = await db.employee.findUnique({ where: { id }, include: { user: { select: { email: true } } } });
  if (!e) notFound();
  if (!e.cardToken) e = await db.employee.update({ where: { id }, data: { cardToken: randomBytes(12).toString("hex") }, include: { user: { select: { email: true } } } });
  const [p, link] = await Promise.all([getCompanyProfile(), verifyUrl(`emp/${e.cardToken}`)]);
  const qr = await qrSvg(link);
  const photo = photoUrl(e);
  const company = p.legalName || BRAND.company;
  const num = `EMP-${String(e.number).padStart(4, "0")}`;
  const [male, female, tone] = STATUS[e.status] ?? STATUS.ACTIVE;
  const status = e.gender === "FEMALE" ? female : male;
  const email = e.user?.email ?? e.personalEmail;
  const phone = intlPhone(e.phone);
  const dept = e.orgDepartment ? (e.orgDepartment.startsWith("قسم") ? e.orgDepartment : `قسم ${e.orgDepartment}`) : null;
  const contact = phone ? `https://wa.me/${phone}` : email ? `mailto:${email}` : null;

  return (
    <div className="space-y-6">
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3">
        <Link href={`/employees/profiles/${id}`} className="link text-sm">→ العودة إلى ملف الموظف</Link>
        <div className="flex gap-2">
          <form action={reissueCard}><input type="hidden" name="id" value={id} />
            <button className="btn-secondary" title="يُبطل رمز البطاقات المطبوعة سابقاً">إعادة إصدار الرمز</button></form>
          <PrintButton />
        </div>
      </div>
      <p className="print:hidden text-sm text-navy-100">اطبع بمقاس 100% (بدون تكبير) ثم قص البطاقة والصق الوجهين، أو أرسل الملف لمطبعة بطاقات PVC. رمز QR يفتح صفحة تحقق عامة بالاسم والمسمى وحالة العمل فقط.</p>

      <div className="emp-cards" dir="rtl">
        {/* الوجه */}
        <div className="emp-card" aria-label={`بطاقة ${e.fullName} — الوجه`}>
          <svg className="emp-card-bg" viewBox="0 0 856 540" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="ec-navy" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#30507f" /><stop offset="1" stopColor="#0f2244" /></linearGradient>
              <linearGradient id="ec-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3dc9b" /><stop offset="0.5" stopColor="#c99a42" /><stop offset="1" stopColor="#f0d48a" /></linearGradient>
              <clipPath id="ec-photo"><path d="M20 20 H352 C414 130, 416 372, 288 520 H20 Z" /></clipPath>
            </defs>
            <path d="M0 0 H380 C450 124, 452 392, 318 540 H0 Z" fill="url(#ec-navy)" />
            <path d="M394 0 C466 124, 468 392, 332 540" fill="none" stroke="url(#ec-gold)" strokeWidth="5" />
            <path d="M600 540 C700 470, 780 470, 856 420" fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.7" />
            {photo ? (
              <image href={photo} x="0" y="0" width="420" height="540" preserveAspectRatio="xMidYMin slice" clipPath="url(#ec-photo)" />
            ) : (
              <g>
                <circle cx="180" cy="250" r="112" fill="#e9d3a0" opacity="0.18" />
                <text x="180" y="290" textAnchor="middle" fontSize="120" fontWeight="700" fill="#f3dc9b" fontFamily="var(--font-display)">{initials(e.fullName)}</text>
              </g>
            )}
          </svg>

          <div className="emp-face">
            <div className="emp-top">
              <span className="emp-logo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={BRAND.logoOnLight} alt={BRAND.short} />
              </span>
              <span className="emp-heading">بطاقة الموظف</span>
            </div>
            {dept && <span className="emp-dept">{dept}</span>}
            <p className="emp-name" title={e.fullName}>{shortName(e.fullName)}</p>
            <p className="emp-title">{e.jobTitle}</p>
            <div className="emp-row">
              <span className="emp-num" dir="ltr">{num}</span>
              <span className={`emp-status is-${tone}`}><i aria-hidden="true" /> {status}</span>
            </div>
            {email && <span className="emp-line"><span dir="ltr">{email}</span><Mail aria-hidden="true" /></span>}
            {phone && <span className="emp-line"><span dir="ltr">{showPhone(phone)}</span><Phone aria-hidden="true" /></span>}
            <div className="emp-actions">
              <Link href={`/employees/profiles/${id}`} className="emp-btn is-solid"><FolderOpen aria-hidden="true" /> فتح الملف</Link>
              {contact
                ? <a href={contact} target="_blank" rel="noopener noreferrer" className="emp-btn"><MessageCircleMore aria-hidden="true" /> تواصل</a>
                : <span className="emp-btn"><MessageCircleMore aria-hidden="true" /> تواصل</span>}
            </div>
          </div>
        </div>

        {/* الظهر */}
        <div className="emp-card" aria-label={`بطاقة ${e.fullName} — الظهر`}>
          <svg className="emp-card-bg" viewBox="0 0 856 540" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="ec-navy2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#30507f" /><stop offset="1" stopColor="#0f2244" /></linearGradient>
              <linearGradient id="ec-gold2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f3dc9b" /><stop offset="0.5" stopColor="#c99a42" /><stop offset="1" stopColor="#f0d48a" /></linearGradient>
            </defs>
            <path d="M0 0 H246 C150 150, 136 384, 226 540 H0 Z" fill="url(#ec-navy2)" />
            <path d="M262 0 C166 150, 152 384, 242 540" fill="none" stroke="url(#ec-gold2)" strokeWidth="5" />
            <path d="M300 120 C460 60, 640 70, 856 30" fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.7" />
            <path d="M330 520 C520 430, 700 470, 856 380" fill="none" stroke="#ffffff" strokeWidth="2" opacity="0.6" />
          </svg>
          <div className="emp-back">
            <span className="emp-logo is-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={BRAND.logoOnLight} alt={company} />
            </span>
            <div className="emp-qr" dangerouslySetInnerHTML={{ __html: qr }} />
            <p className="emp-scan">امسح لعرض الملف الوظيفي</p>
            <span className="emp-rule" aria-hidden="true" />
            <span className="emp-num" dir="ltr">{num}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
