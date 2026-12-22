"use client";

// «تقليل الحركة»: يوقف التأثيرات المتحركة في المنصة على هذا الجهاز (يُحفظ محلياً)
import { useEffect, useState } from "react";
import { PartyPopper, Sparkles } from "lucide-react";
import { CELEBRATE_KEY } from "@/lib/celebrate";

export default function MotionToggle() {
  const [reduce, setReduce] = useState(false);
  const [party, setParty] = useState(true);
  useEffect(() => {
    setReduce(document.documentElement.dataset.motion === "reduce");
    try { setParty(localStorage.getItem(CELEBRATE_KEY) !== "off"); } catch {}
  }, []);
  const toggleParty = () => {
    const next = !party;
    try { localStorage.setItem(CELEBRATE_KEY, next ? "on" : "off"); } catch {}
    setParty(next);
  };
  const toggle = () => {
    const next = !reduce;
    if (next) document.documentElement.dataset.motion = "reduce"; else delete document.documentElement.dataset.motion;
    try { localStorage.setItem("ngt-motion", next ? "reduce" : "full"); } catch {}
    setReduce(next);
  };
  return (
    <>
      <button type="button" onClick={toggle} role="switch" aria-checked={reduce}>
        <Sparkles size={16} className="text-gold-300" /> {reduce ? "تشغيل الحركة والتأثيرات" : "تقليل الحركة"}
      </button>
      {!reduce && (
        <button type="button" onClick={toggleParty} role="switch" aria-checked={party}>
          <PartyPopper size={16} className="text-gold-300" /> {party ? "إيقاف احتفال الإنجاز" : "تشغيل احتفال الإنجاز"}
        </button>
      )}
    </>
  );
}
