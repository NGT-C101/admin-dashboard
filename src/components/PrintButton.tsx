"use client";
import { Printer } from "lucide-react";
export default function PrintButton({ label = "طباعة / حفظ PDF" }: { label?: string }) {
  return <button onClick={() => window.print()} className="btn-primary print:hidden"><Printer size={16} aria-hidden="true" /> {label}</button>;
}
