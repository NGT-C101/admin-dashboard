// لوجو بإضاءة متحركة: لمعة ذهبية تعبر الشعار كل بضع ثوانٍ + توهج هادئ (محصورة داخل شكل الشعار)
import Image from "next/image";
import type { CSSProperties } from "react";

export default function ShineLogo({ src, alt, width, height, className = "", priority, glow = "rgba(212,165,72,0.45)" }: {
  src: string; alt: string; width: number; height: number; className?: string; priority?: boolean; glow?: string;
}) {
  return (
    <span className={`logo-shine ${className}`} style={{ "--logo-mask": `url(${src})`, "--logo-glow": glow } as CSSProperties}>
      <Image src={src} alt={alt} width={width} height={height} priority={priority} className="block h-full w-auto" />
      <span className="logo-shine__sweep" aria-hidden="true" />
    </span>
  );
}
