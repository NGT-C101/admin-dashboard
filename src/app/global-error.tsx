"use client";

// خطأ في هيكل التطبيق نفسه (نادر): صفحة مستقلة بلا اعتماد على الأنماط
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ margin: 0, minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#0b1530", color: "#f3f5fa", fontFamily: "system-ui, sans-serif" }}>
        <div role="alert" style={{ maxWidth: 440, padding: 32, textAlign: "center" }}>
          <h1 style={{ fontSize: 24 }}>تعذّر تحميل المنصة</h1>
          <p style={{ color: "#b9c2d4" }}>حدث خطأ غير متوقع. أعد المحاولة، وإن تكرر فأبلغ الدعم الفني.</p>
          {error.digest && <p style={{ fontSize: 12, color: "#8a96ad" }}>رمز الخطأ: <span dir="ltr">{error.digest}</span></p>}
          <button type="button" onClick={reset} style={{ marginTop: 12, padding: "10px 20px", borderRadius: 12, border: 0, background: "#d4a548", color: "#0b1530", fontWeight: 700, cursor: "pointer" }}>إعادة المحاولة</button>
        </div>
      </body>
    </html>
  );
}
