// أسماء عربية لأشهر الحقول في سجل التدقيق (ما لا يوجد هنا يظهر باسمه التقني)
export const FIELD_LABELS: Record<string, string> = {
  name: "الاسم", fullName: "الاسم", fullNameEn: "الاسم بالإنجليزية", title: "العنوان", subject: "الموضوع", description: "الوصف", body: "النص",
  email: "البريد", phone: "الجوال", phone2: "جوال إضافي", city: "المدينة", nationality: "الجنسية", nationalId: "رقم الهوية",
  notes: "ملاحظات", note: "ملاحظة", status: "الحالة", active: "نشط", role: "الدور", "كلمة المرور": "كلمة المرور",
  mustChangePassword: "تغيير كلمة المرور إلزامي", permissions: "الصلاحيات", autoAssign: "التوزيع التلقائي", assignableServices: "خدمات التوزيع",
  assigneeId: "المسؤول", accountManagerId: "مدير الحساب", managerId: "المدير المباشر", stageId: "المرحلة", priority: "الأولوية", confidential: "سرية",
  dueDate: "تاريخ الاستحقاق", acceptedAt: "الاستلام", fee: "الأتعاب", govFees: "الرسوم الحكومية", serviceTypeId: "الخدمة", govEntityId: "الجهة",
  companyId: "الشركة", clientId: "العميل", employeeId: "الموظف", transactionId: "المعاملة", userId: "المستخدم",
  crNumber: "السجل التجاري", crExpiry: "انتهاء السجل", unifiedNumber: "الرقم الموحد", vatNumber: "الرقم الضريبي", nitaqat: "النطاق",
  vip: "مميز", archivedAt: "الأرشفة", logoKey: "الشعار", photoKey: "الصورة",
  startDate: "تاريخ البداية", endDate: "تاريخ النهاية", value: "القيمة", type: "النوع", kind: "النوع",
  jobTitle: "المسمى الوظيفي", orgDepartment: "الإدارة", hireDate: "تاريخ الالتحاق", basicSalary: "الراتب الأساسي", housingAllowance: "بدل السكن",
  transportAllowance: "بدل النقل", otherAllowances: "بدلات أخرى", iban: "الآيبان", idExpiry: "انتهاء الهوية", passportExpiry: "انتهاء الجواز",
  contractEnd: "نهاية العقد", terminatedAt: "إنهاء الخدمة",
  checkIn: "الحضور", checkOut: "الانصراف", date: "التاريخ", decidedAt: "القرار", decidedById: "صاحب القرار", reason: "السبب",
  total: "الإجمالي", subtotal: "المجموع", vatAmount: "الضريبة", validUntil: "صالح حتى", items: "البنود",
  fileName: "اسم الملف", expiresAt: "تاريخ الانتهاء", storageKey: "الملف",
  key: "المفتاح", order: "الترتيب", readyForDelivery: "جاهزة للتسليم",
  // السلف
  requestedAmount: "المبلغ المطلوب", amount: "المبلغ", installments: "عدد الأقساط", installmentAmount: "القسط الشهري", startMonth: "أول شهر خصم",
  skipMonths: "الأشهر المؤجلة", exceptionNote: "سبب الاستثناء", rejectReason: "سبب الرفض", settledAt: "السداد الكامل", approvedAt: "الاعتماد",
  approvedById: "المعتمِد", managerDecidedAt: "قرار المدير", managerDecidedById: "المدير المباشر", requestedById: "مقدّم الطلب", advanceDeduction: "قسط السلفة",
  repayments: "السداد",
  // المخالفات
  occurredAt: "تاريخ المخالفة", discoveredAt: "تاريخ الاكتشاف", replyDeadline: "مهلة الرد", reply: "إفادة الموظف", repliedAt: "تاريخ الإفادة",
  occurrence: "رقم التكرار", penaltyKind: "نوع الجزاء", penaltyValue: "قيمة الجزاء", penaltyText: "الجزاء", deductionAmount: "مبلغ الحسم",
  deductFrom: "بداية الخصم", decisionNote: "ملاحظة القرار", steps: "جزاءات اللائحة", penaltyDeduction: "خصم الجزاءات",
  // الأهداف
  metric: "طريقة القياس", target: "المستهدف", weight: "الوزن", manualValue: "المحقق", progressNote: "ملاحظة الإنجاز", agreedAt: "موافقة الموظف", employeeComment: "تعليق الموظف",
  // التدريب والشهادات
  provider: "الجهة المدرِّبة", hours: "الساعات", cost: "التكلفة", location: "المكان", certName: "الشهادة الممنوحة", certValidMonths: "صلاحية الشهادة (أشهر)",
  completedAt: "رصد النتائج", score: "الدرجة", issuer: "الجهة المانحة", certNumber: "رقم الشهادة", issuedAt: "تاريخ الإصدار", courseId: "الدورة", enrollmentId: "الدورة",
  // الإعلانات
  category: "التصنيف", departments: "الإدارات المستهدفة", urgent: "عاجل", pinned: "مثبت", requireAck: "الإقرار بالاطلاع",
  publishAt: "موعد النشر", notifiedAt: "إرسال الإشعارات", createdById: "الناشر", mimeType: "نوع الملف", size: "الحجم",
};
export const fieldLabel = (f: string) => FIELD_LABELS[f] ?? f;
