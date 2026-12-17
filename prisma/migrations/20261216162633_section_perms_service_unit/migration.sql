-- ملاحظة: جداول الأقسام الإدارية (OrgSection/OrgUnit) نُقلت إلى هنا من 20261217100000_org_sections
-- لأن ذلك الترحيل يحمل تاريخاً لاحقاً بينما هذا يعتمد عليه؛ فالتثبيت على قاعدة جديدة كان يفشل.
-- الخوادم القائمة طبّقت الترحيلين سابقاً ولا يُعاد تنفيذ أي منهما.

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "orgUnitId" TEXT;

-- CreateTable
CREATE TABLE "OrgSection" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT NOT NULL DEFAULT 'building',
    "art" TEXT NOT NULL DEFAULT 'admin-affairs',
    "order" INTEGER NOT NULL DEFAULT 0,
    "managerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrgUnit" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "managerId" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrgUnit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgSection_name_key" ON "OrgSection"("name");

-- CreateIndex
CREATE UNIQUE INDEX "OrgUnit_sectionId_name_key" ON "OrgUnit"("sectionId", "name");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgSection" ADD CONSTRAINT "OrgSection_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "OrgSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- القائمة المقترحة للأقسام الإدارية وإداراتها (قابلة للتعديل من صفحة «الأقسام الإدارية»)
-- «تقنية المعلومات» أصبحت «الدعم الفني» بطلب المالك
UPDATE "Employee" SET "orgDepartment" = 'الدعم الفني' WHERE "orgDepartment" = 'تقنية المعلومات';
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_support','الدعم الفني','دعم المستخدمين والأنظمة والشبكات وأمن المعلومات','headset','support',0) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_support_1','دعم المستخدمين',"id",0 FROM "OrgSection" WHERE "name" = 'الدعم الفني' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_support_2','الأنظمة والتطبيقات',"id",1 FROM "OrgSection" WHERE "name" = 'الدعم الفني' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_support_3','الشبكات والبنية التحتية',"id",2 FROM "OrgSection" WHERE "name" = 'الدعم الفني' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_support_4','أمن المعلومات',"id",3 FROM "OrgSection" WHERE "name" = 'الدعم الفني' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_accounts','الحسابات','المحاسبة والفوترة والتحصيل والمدفوعات','wallet','accounts',1) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_accounts_1','المحاسبة العامة',"id",0 FROM "OrgSection" WHERE "name" = 'الحسابات' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_accounts_2','الفوترة والتحصيل',"id",1 FROM "OrgSection" WHERE "name" = 'الحسابات' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_accounts_3','المدفوعات والمصروفات',"id",2 FROM "OrgSection" WHERE "name" = 'الحسابات' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_accounts_4','الزكاة والضريبة',"id",3 FROM "OrgSection" WHERE "name" = 'الحسابات' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_marketing','التسويق والإعلام','التسويق الرقمي والمحتوى والمبيعات والإعلام','target','marketing',2) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_marketing_1','التسويق الرقمي',"id",0 FROM "OrgSection" WHERE "name" = 'التسويق والإعلام' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_marketing_2','المحتوى والتصميم',"id",1 FROM "OrgSection" WHERE "name" = 'التسويق والإعلام' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_marketing_3','المبيعات وتطوير الأعمال',"id",2 FROM "OrgSection" WHERE "name" = 'التسويق والإعلام' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_marketing_4','الإعلام والتغطية',"id",3 FROM "OrgSection" WHERE "name" = 'التسويق والإعلام' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_pr','العلاقات العامة','الشراكات والجهات والفعاليات ورضا العملاء','megaphone','pr',3) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_pr_1','الشراكات والجهات',"id",0 FROM "OrgSection" WHERE "name" = 'العلاقات العامة' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_pr_2','الفعاليات والمؤتمرات',"id",1 FROM "OrgSection" WHERE "name" = 'العلاقات العامة' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_pr_3','رضا العملاء',"id",2 FROM "OrgSection" WHERE "name" = 'العلاقات العامة' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_top','الإدارة العليا','القيادة والتخطيط الاستراتيجي واتخاذ القرار','crown','executive',4) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_top_1','مكتب المدير العام',"id",0 FROM "OrgSection" WHERE "name" = 'الإدارة العليا' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_top_2','التخطيط الاستراتيجي',"id",1 FROM "OrgSection" WHERE "name" = 'الإدارة العليا' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_top_3','الجودة والتطوير المؤسسي',"id",2 FROM "OrgSection" WHERE "name" = 'الإدارة العليا' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_top_4','الشؤون القانونية',"id",3 FROM "OrgSection" WHERE "name" = 'الإدارة العليا' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_hr','الموارد البشرية','التوظيف وشؤون الموظفين والرواتب والتدريب','users','employees',5) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_hr_1','التوظيف والاستقطاب',"id",0 FROM "OrgSection" WHERE "name" = 'الموارد البشرية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_hr_2','شؤون الموظفين',"id",1 FROM "OrgSection" WHERE "name" = 'الموارد البشرية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_hr_3','الرواتب والمزايا',"id",2 FROM "OrgSection" WHERE "name" = 'الموارد البشرية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_hr_4','التدريب والتطوير',"id",3 FROM "OrgSection" WHERE "name" = 'الموارد البشرية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_service','خدمة العملاء','استقبال العملاء ومتابعتهم ومعالجة الشكاوى','messages','service',6) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_service_1','الاستقبال',"id",0 FROM "OrgSection" WHERE "name" = 'خدمة العملاء' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_service_2','علاقات العملاء',"id",1 FROM "OrgSection" WHERE "name" = 'خدمة العملاء' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_service_3','الشكاوى والمتابعة',"id",2 FROM "OrgSection" WHERE "name" = 'خدمة العملاء' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_gov','المعاملات الحكومية','إنجاز المعاملات لدى الجهات الحكومية ومتابعتها','clipboard','requests',7) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_gov_1','معاملات وزارة التجارة',"id",0 FROM "OrgSection" WHERE "name" = 'المعاملات الحكومية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_gov_2','معاملات الموارد البشرية والتأمينات',"id",1 FROM "OrgSection" WHERE "name" = 'المعاملات الحكومية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_gov_3','معاملات الاستثمار',"id",2 FROM "OrgSection" WHERE "name" = 'المعاملات الحكومية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_gov_4','معاملات البلديات',"id",3 FROM "OrgSection" WHERE "name" = 'المعاملات الحكومية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_gov_5','التعقيب والمتابعة',"id",4 FROM "OrgSection" WHERE "name" = 'المعاملات الحكومية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgSection" ("id","name","description","icon","art","order") VALUES ('orgsec_admin','الشؤون الإدارية','الصادر والوارد والأرشيف والمشتريات والخدمات المساندة','folder','admin-affairs',8) ON CONFLICT ("name") DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_admin_1','الصادر والوارد',"id",0 FROM "OrgSection" WHERE "name" = 'الشؤون الإدارية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_admin_2','الأرشيف',"id",1 FROM "OrgSection" WHERE "name" = 'الشؤون الإدارية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_admin_3','المشتريات',"id",2 FROM "OrgSection" WHERE "name" = 'الشؤون الإدارية' ON CONFLICT DO NOTHING;
INSERT INTO "OrgUnit" ("id","name","sectionId","order") SELECT 'orgunit_admin_4','الأصول والخدمات المساندة',"id",3 FROM "OrgSection" WHERE "name" = 'الشؤون الإدارية' ON CONFLICT DO NOTHING;

-- ===== تعديلات هذا الترحيل =====
-- AlterTable
ALTER TABLE "ServiceType" ADD COLUMN     "orgUnitId" TEXT;

-- AlterTable
ALTER TABLE "OrgSection" ADD COLUMN     "defaultPerms" JSONB;

-- AddForeignKey
ALTER TABLE "ServiceType" ADD CONSTRAINT "ServiceType_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

