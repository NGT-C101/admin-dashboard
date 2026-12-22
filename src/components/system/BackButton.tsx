"use client";

import { ArrowRight } from "lucide-react";

// رجوع للصفحة السابقة (أو الرئيسية إن لم توجد)
export default function BackButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => (history.length > 1 ? history.back() : location.assign("/"))}>
      <ArrowRight size={16} aria-hidden="true" /> رجوع
    </button>
  );
}
