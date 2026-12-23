// توحيد مسار الصفحة لقياس السرعة: أرقام السجلات تصبح [id] حتى تُجمع صفحات النوع الواحد معاً
export function perfPath(path: string) {
  const clean = path.split(/[?#]/)[0].slice(0, 200);
  return clean
    .split("/")
    .map((seg) => (/^c[a-z0-9]{20,}$/.test(seg) || /^\d+$/.test(seg) || /^[0-9a-f-]{32,36}$/i.test(seg) || seg.length > 40 ? "[id]" : seg))
    .join("/") || "/";
}
