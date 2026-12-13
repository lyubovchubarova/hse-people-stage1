const CYRILLIC = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

function printable(value, limit = 140) {
  if (typeof value !== "string") return "Unspecified";
  const text = [...value.slice(0, limit).normalize("NFC")]
    .map((character) => {
      const transliteration = CYRILLIC[character.toLowerCase()];
      if (transliteration !== undefined)
        return character === character.toUpperCase()
          ? transliteration.charAt(0).toUpperCase() + transliteration.slice(1)
          : transliteration;
      return /[\x20-\x7e]/.test(character) ? character : " ";
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
  return text || "Unspecified";
}

function literal(text) {
  return text.replace(/([\\()])/g, "\\$1");
}

// Even 46 of Helvetica's widest ASCII glyphs fit in the 516-point text area.
function lines(text, width = 46) {
  const result = [];
  let rest = text;
  while (rest.length > width) {
    let split = rest.lastIndexOf(" ", width);
    if (split < width / 2) split = width;
    result.push(rest.slice(0, split));
    rest = rest.slice(split).trimStart();
  }
  result.push(rest);
  return result;
}

/** A deliberately fictional one-page example; no employer or financial claims. */
export function createDemoCertificate({
  id,
  employee_id,
  employee_name,
  certificate_type,
  created_at,
} = {}) {
  const type =
    certificate_type === "employment"
      ? "Employment"
      : certificate_type === "income"
        ? "Income"
        : "Unspecified";
  const content = [
    "q 0.94 g BT /F1 100 Tf 1 0 0 1 120 380 Tm (DEMO) Tj ET Q",
    "0.12 0.18 0.28 rg",
    "BT /F1 11 Tf 1 0 0 1 48 744 Tm (EMPLOYEE SERVICES / SYNTHETIC EXAMPLE) Tj ET",
    "0.7 0.12 0.12 rg",
    "BT /F1 23 Tf 1 0 0 1 48 696 Tm (DEMO - NOT A REAL DOCUMENT) Tj ET",
    "0.12 0.18 0.28 rg",
  ];
  let y = 648;
  const paragraphs = [
    `${type} certificate example`,
    `Request reference: ${printable(id)}`,
    `Synthetic employee ID: ${printable(employee_id)}`,
    `Synthetic name (Latin): ${printable(employee_name)}`,
    `Request created: ${printable(created_at, 40)}`,
    "This fictional sample demonstrates the portal download workflow only.",
    "It does not certify employment, earnings, identity or entitlement.",
    "No employer, salary, official signature or seal is represented.",
    "Do not submit this example as evidence to any organization.",
  ];
  for (const paragraph of paragraphs) {
    for (const line of lines(paragraph)) {
      content.push(`BT /F1 11 Tf 1 0 0 1 48 ${y} Tm (${literal(line)}) Tj ET`);
      y -= 18;
    }
    y -= 10;
  }
  content.push(
    "0.7 0.12 0.12 rg BT /F1 11 Tf 1 0 0 1 48 72 Tm (DEMO / NOT A REAL DOCUMENT / Page 1 of 1) Tj ET",
  );
  const stream = content.join("\n") + "\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1))
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
