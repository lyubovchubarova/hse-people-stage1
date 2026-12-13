"""Build the Stage3 working report from structured source; no invented placeholders."""

from pathlib import Path
import argparse, json, re, zipfile
from docx import Document
from docx.shared import Mm, Pt, Inches, RGBColor
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]


def font(run, size=12, bold=None):
    run.font.name = "Times New Roman"
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor(0, 0, 0)
    if bold is not None:
        run.bold = bold
    props = run._element.get_or_add_rPr()
    f = OxmlElement("w:rFonts")
    f.set(qn("w:ascii"), "Times New Roman")
    f.set(qn("w:hAnsi"), "Times New Roman")
    f.set(qn("w:eastAsia"), "Times New Roman")
    props.append(f)


def build(output, source, summary, toc_pages=None):
    sections = json.loads(source.read_text())
    values = json.loads(summary.read_text())
    toc_pages = toc_pages or {}

    def value(v):
        if isinstance(v, str):

            def replace(m):
                if m.group(1) not in values:
                    raise ValueError("Missing placeholder " + m.group(1))
                return str(values[m.group(1)])

            return re.sub(r"\{([a-z_]+)\}", replace, v)
        return v

    d = Document()
    sec = d.sections[0]
    sec.page_width = Mm(210)
    sec.page_height = Mm(297)
    sec.left_margin = Mm(30)
    sec.right_margin = Mm(15)
    sec.top_margin = Mm(20)
    sec.bottom_margin = Mm(20)
    sec.footer_distance = Mm(10)
    sec.different_first_page_header_footer = True
    normal = d.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(12)
    normal.paragraph_format.line_spacing = 1.12
    normal.paragraph_format.space_after = Pt(7)
    for name, size in [("Heading 1", 14), ("Heading 2", 13)]:
        s = d.styles[name]
        s.font.name = "Times New Roman"
        s.font.size = Pt(size)
        s.font.bold = True
        s.font.color.rgb = RGBColor(0, 0, 0)
        s.paragraph_format.space_before = Pt(0)
        s.paragraph_format.space_after = Pt(12)
    d.styles["Title"].font.color.rgb = RGBColor(0, 0, 0)
    for border in list(d.styles.element.xpath(".//w:pBdr")):
        border.getparent().remove(border)
    footer = sec.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    field = OxmlElement("w:fldSimple")
    field.set(qn("w:instr"), "PAGE")
    footer._p.append(field)
    fr = OxmlElement("w:r")
    ft = OxmlElement("w:t")
    ft.text = "1"
    fr.append(ft)
    field.append(fr)
    d.core_properties.title = "People. Технико-экономическое обоснование системы сопровождения релокации"
    d.core_properties.author = "Любовь Чубарова"
    d.core_properties.subject = "Этап 3"
    d.core_properties.comments = ""
    p = d.add_paragraph("НИУ ВШЭ · МИЭМ")
    p.alignment = 1
    p.paragraph_format.space_after = Pt(105)
    for text, size, bold in [
        ("PEOPLE", 24, True),
        ("Технико-экономическое обоснование\nсистемы сопровождения релокации", 20, True),
        ("Рабочий отчёт", 14, False),
        ("Этап 3", 14, False),
    ]:
        p = d.add_paragraph(style="Title" if size == 20 else None)
        p.alignment = 1
        p.paragraph_format.space_after = Pt(16)
        font(p.add_run(text), size, bold)
    p = d.add_paragraph()
    p.paragraph_format.space_before = Pt(85)
    p.alignment = 2
    font(p.add_run("Любовь Чубарова\nПМИИ-251"), 12)
    d.add_page_break()
    d.add_heading("Содержание", level=1)
    entries = []
    for i, s in enumerate(sections):
        if "Продолжение" in s["title"]:
            continue
        entries.append((i, s["title"]))
        p = d.add_paragraph()
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.0
        tabs = OxmlElement("w:tabs")
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "right")
        tab.set(qn("w:pos"), "9360")
        tab.set(qn("w:leader"), "dot")
        tabs.append(tab)
        p._p.get_or_add_pPr().append(tabs)
        link = OxmlElement("w:hyperlink")
        link.set(qn("w:anchor"), "section_" + str(i))
        run = OxmlElement("w:r")
        rp = OxmlElement("w:rPr")
        fonts = OxmlElement("w:rFonts")
        fonts.set(qn("w:ascii"), "Times New Roman")
        fonts.set(qn("w:hAnsi"), "Times New Roman")
        rp.append(fonts)
        size = OxmlElement("w:sz")
        size.set(qn("w:val"), "22")
        rp.append(size)
        run.append(rp)
        t = OxmlElement("w:t")
        t.text = s["title"]
        run.append(t)
        link.append(run)
        if toc_pages:
            tab_run = OxmlElement("w:r")
            tab_run.append(OxmlElement("w:tab"))
            link.append(tab_run)
            page_run = OxmlElement("w:r")
            page_text = OxmlElement("w:t")
            page_text.text = str(toc_pages.get(str(i), ""))
            page_run.append(page_text)
            link.append(page_run)
        p._p.append(link)
    for i, s in enumerate(sections):
        heading = d.add_heading(
            s["title"].replace(" Продолжение", " (продолжение)"),
            level=1 if not re.match(r"^\d+\.\d+", s["title"]) else 2,
        )
        heading.paragraph_format.page_break_before = True
        start = OxmlElement("w:bookmarkStart")
        start.set(qn("w:id"), str(i + 1))
        start.set(qn("w:name"), "section_" + str(i))
        heading._p.insert(0, start)
        end = OxmlElement("w:bookmarkEnd")
        end.set(qn("w:id"), str(i + 1))
        heading._p.append(end)
        for b in s["blocks"]:
            if b["type"] == "p":
                p = d.add_paragraph(value(b["text"]))
                p.alignment = WD_ALIGN_PARAGRAPH.LEFT if b["text"].startswith("[") else WD_ALIGN_PARAGRAPH.JUSTIFY
            elif b["type"] == "image":
                path = ROOT / b["file"]
                if not path.exists():
                    raise ValueError("Missing image " + str(path))
                with Image.open(path) as im:
                    w, h = im.size
                width = min(6.496, float(b.get("maxh", 7.4)) * w / h)
                p = d.add_paragraph()
                p.alignment = 1
                p.paragraph_format.space_after = Pt(4)
                p.paragraph_format.keep_with_next = True
                p.add_run().add_picture(str(path), width=Inches(width))
                p = d.add_paragraph(b["caption"])
                p.alignment = 1
                p.paragraph_format.space_after = Pt(9)
                for r in p.runs:
                    font(r, 10.5)
            elif b["type"] == "table":
                table = d.add_table(rows=1, cols=len(b["head"]))
                table.autofit = False
                table.style = "Table Grid"
                widths = b.get("widths", [6.496 / len(b["head"])] * len(b["head"]))
                total = sum(widths)
                widths = [x / total * 6.496 for x in widths]
                for column, width in zip(table.columns, widths):
                    column.width = Inches(width)
                for j, title in enumerate(b["head"]):
                    table.rows[0].cells[j].text = value(title)
                repeat = OxmlElement("w:tblHeader")
                table.rows[0]._tr.get_or_add_trPr().append(repeat)
                for row in b["rows"]:
                    cells = table.add_row().cells
                    for j, text in enumerate(row):
                        cells[j].text = value(text)
                for n, row in enumerate(table.rows):
                    no = OxmlElement("w:cantSplit")
                    row._tr.get_or_add_trPr().append(no)
                    for j, c in enumerate(row.cells):
                        c.width = Inches(widths[j])
                        tc = c._tc.get_or_add_tcPr()
                        c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
                        borders = OxmlElement("w:tcBorders")
                        for side in ["top", "left", "bottom", "right"]:
                            border = OxmlElement("w:" + side)
                            border.set(qn("w:val"), "single")
                            border.set(qn("w:sz"), "4")
                            border.set(qn("w:color"), "D9D9D9")
                            borders.append(border)
                        tc.append(borders)
                        if n == 0:
                            shade = OxmlElement("w:shd")
                            shade.set(qn("w:fill"), "F2F2F2")
                            tc.append(shade)
                        m = OxmlElement("w:tcMar")
                        for side in ["top", "left", "bottom", "right"]:
                            e = OxmlElement("w:" + side)
                            e.set(qn("w:w"), "70")
                            e.set(qn("w:type"), "dxa")
                            m.append(e)
                        tc.append(m)
                        for p in c.paragraphs:
                            p.paragraph_format.line_spacing = 1.0
                            p.paragraph_format.space_after = Pt(3)
                            p.paragraph_format.keep_with_next = n == 0
                            for r in p.runs:
                                font(r, 10.5, n == 0)
                p = d.add_paragraph()
                p.paragraph_format.space_after = Pt(2)
                p.paragraph_format.space_before = Pt(0)
            else:
                raise ValueError("Unknown block " + b["type"])
    output.parent.mkdir(parents=True, exist_ok=True)
    d.save(output)
    # Remove generator timestamps, preserving real Git/evidence timestamps elsewhere.
    with zipfile.ZipFile(output) as z:
        files = {n: z.read(n) for n in z.namelist()}
    from lxml import etree

    root = etree.fromstring(files["docProps/core.xml"])
    for tag in [
        "{http://purl.org/dc/terms/}created",
        "{http://purl.org/dc/terms/}modified",
    ]:
        for node in root.findall(tag):
            root.remove(node)
    files["docProps/core.xml"] = etree.tostring(
        root, xml_declaration=True, encoding="UTF-8", standalone=True
    )
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as z:
        for n, data in files.items():
            z.writestr(n, data)
    print(
        json.dumps(
            {
                "output": str(output),
                "sections": len(sections),
                "toc_entries": len(entries),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("--output", type=Path, default=ROOT / "report/People-Этап3.docx")
    a.add_argument("--sections", type=Path, default=ROOT / "stage3/report/sections.json")
    a.add_argument("--summary", type=Path, default=ROOT / "stage3/report/values.json")
    a.add_argument("--toc-pages", type=Path)
    args = a.parse_args()
    build(
        args.output,
        args.sections,
        args.summary,
        json.loads(args.toc_pages.read_text()) if args.toc_pages else None,
    )
