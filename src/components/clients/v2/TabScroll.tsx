"use client";
// يُظهر التبويب النشط داخل شريط التبويبات القابل للتمرير (مهم على الموبايل)
import { useEffect } from "react";

export default function TabScroll({ current }: { current: string }) {
  useEffect(() => {
    document.querySelector<HTMLElement>(".cl-tabs .cl-tab.is-on")?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [current]);
  return null;
}
