import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# Palette
BG_DARK = RGBColor(15, 23, 42)        # #0F172A Slate 900
LAYER_BLUE = RGBColor(17, 28, 51)     # #111C33
LAYER_AMBER = RGBColor(20, 29, 47)    # #141D2F
LAYER_GREEN = RGBColor(15, 29, 50)    # #0F1D32
LAYER_PURPLE = RGBColor(21, 27, 51)   # #151B33
CARD_BG = RGBColor(30, 41, 59)        # #1E293B Slate 800
CARD_ALT = RGBColor(23, 33, 50)       # Darker row
CARD_GREEN = RGBColor(18, 53, 50)     # #123532
BORDER = RGBColor(51, 65, 85)         # #334155 Slate 700
BLUE = RGBColor(59, 130, 246)         # #3B82F6
BLUE_LIGHT = RGBColor(147, 197, 253)  # #93C5FD
EMERALD = RGBColor(16, 185, 129)      # #10B981
EMERALD_LIGHT = RGBColor(110, 231, 183)
PURPLE = RGBColor(139, 92, 246)       # #8B5CF6
PURPLE_LIGHT = RGBColor(196, 181, 253)
INDIGO = RGBColor(99, 102, 241)       # #6366F1
AMBER = RGBColor(245, 158, 11)        # #F59E0B
AMBER_LIGHT = RGBColor(252, 211, 77)
WHITE = RGBColor(248, 250, 252)       # #F8FAFC
MUTED = RGBColor(148, 163, 184)       # #94A3B8
RED = RGBColor(239, 68, 68)           # #EF4444
RED_LIGHT = RGBColor(252, 165, 165)   # #FCA5A5


def set_slide_bg(slide, color=BG_DARK):
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_header(slide, title, subtitle, accent_color=BLUE):
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.08))
    bar.fill.solid()
    bar.fill.fore_color.rgb = accent_color
    bar.line.fill.background()

    tb = slide.shapes.add_textbox(Inches(0.6), Inches(0.24), Inches(12.1), Inches(0.9))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = title
    p.font.size = Pt(25)
    p.font.bold = True
    p.font.color.rgb = WHITE
    p.font.name = "Calibri"

    p2 = tf.add_paragraph()
    p2.text = subtitle
    p2.font.size = Pt(12.5)
    p2.font.color.rgb = MUTED
    p2.font.name = "Calibri"
    p2.space_before = Pt(3)


def add_card(slide, left, top, width, height, title=None, accent=BLUE, fill_color=CARD_BG, border_color=BORDER, border_pt=1):
    card = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    card.adjustments[0] = 0.04
    card.fill.solid()
    card.fill.fore_color.rgb = fill_color
    card.line.color.rgb = border_color
    card.line.width = Pt(border_pt)

    if title:
        tb = slide.shapes.add_textbox(Inches(left + 0.14), Inches(top + 0.1), Inches(width - 0.28), Inches(0.38))
        tf = tb.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = accent
        p.font.name = "Calibri"
        p.alignment = PP_ALIGN.CENTER
    return card


def add_node_box(slide, left, top, width, height, label, fill_color=CARD_BG, border_color=BORDER, text_color=WHITE, font_size=12, border_pt=1.2):
    box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    box.adjustments[0] = 0.12
    box.fill.solid()
    box.fill.fore_color.rgb = fill_color
    box.line.color.rgb = border_color
    box.line.width = Pt(border_pt)

    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = label
    p.font.size = Pt(font_size)
    p.font.bold = True
    p.font.color.rgb = text_color
    p.font.name = "Calibri"
    p.alignment = PP_ALIGN.CENTER
    return box


def add_line_seg(slide, left, top, width, height, color):
    seg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    seg.fill.solid()
    seg.fill.fore_color.rgb = color
    seg.line.fill.background()
    return seg


def add_arrow_head(slide, left, top, direction, color, size=0.12):
    shape_type = {
        "right": MSO_SHAPE.ISOSCELES_TRIANGLE,
        "left": MSO_SHAPE.ISOSCELES_TRIANGLE,
        "down": MSO_SHAPE.ISOSCELES_TRIANGLE,
        "up": MSO_SHAPE.ISOSCELES_TRIANGLE,
    }[direction]
    tri = slide.shapes.add_shape(shape_type, Inches(left), Inches(top), Inches(size), Inches(size))
    tri.fill.solid()
    tri.fill.fore_color.rgb = color
    tri.line.fill.background()
    if direction == "right":
        tri.rotation = 90
    elif direction == "left":
        tri.rotation = 270
    elif direction == "down":
        tri.rotation = 180
    return tri


def add_label(slide, left, top, width, text, color, size=9.5):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(0.24))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(size)
    p.font.bold = True
    p.font.color.rgb = color
    p.font.name = "Calibri"
    p.alignment = PP_ALIGN.CENTER


def add_bullets(slide, left, top, width, height, items, font_size=12.5):
    tb = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, (lead, body) in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(7)
        r1 = p.add_run()
        r1.text = f"• {lead}: " if lead else "• "
        r1.font.bold = True
        r1.font.size = Pt(font_size)
        r1.font.color.rgb = WHITE
        r1.font.name = "Calibri"

        r2 = p.add_run()
        r2.text = body
        r2.font.size = Pt(font_size)
        r2.font.color.rgb = MUTED
        r2.font.name = "Calibri"


def style_table(table, col_widths, headers, rows, font_size=10.5, header_bg=BLUE):
    for idx, w in enumerate(col_widths):
        table.columns[idx].width = Inches(w)

    for c_idx, h_text in enumerate(headers):
        cell = table.cell(0, c_idx)
        cell.fill.solid()
        cell.fill.fore_color.rgb = header_bg
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = cell.text_frame.paragraphs[0]
        p.text = h_text
        p.font.size = Pt(font_size)
        p.font.bold = True
        p.font.color.rgb = WHITE
        p.font.name = "Calibri"

    for r_idx, row_data in enumerate(rows, start=1):
        bg = CARD_BG if r_idx % 2 == 1 else CARD_ALT
        for c_idx, val in enumerate(row_data):
            cell = table.cell(r_idx, c_idx)
            cell.fill.solid()
            cell.fill.fore_color.rgb = bg
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = cell.text_frame.paragraphs[0]
            p.text = str(val)
            p.font.size = Pt(font_size)
            p.font.bold = (c_idx == 0)
            p.font.color.rgb = WHITE if c_idx in (0, len(row_data) - 1) else MUTED
            p.font.name = "Calibri"


def build_editable_architecture_slide(slide):
    set_slide_bg(slide)
    add_header(
        slide,
        "TechyGeekHub (TGH) HR Agent — High-Level Architecture",
        "100% Editable Architecture Diagram  |  Channels -> AI Gateway -> n8n & Semantic Cache -> Knowledge & Jira -> Admin & Audit",
        BLUE,
    )

    # Layer 1: Users & Chat Channels
    add_card(slide, 0.38, 1.95, 2.20, 2.80, "1. USERS & CHAT CHANNELS", BLUE_LIGHT, LAYER_BLUE, BLUE, 1.8)
    add_node_box(slide, 0.58, 2.68, 1.80, 0.66, "Employees")
    add_node_box(slide, 0.58, 3.68, 1.80, 0.72, "Microsoft Teams & Slack")

    # Layer 2: AI Gateway
    add_card(slide, 2.92, 1.95, 2.08, 2.80, "2. AI GATEWAY", AMBER_LIGHT, LAYER_AMBER, AMBER, 1.8)
    add_node_box(slide, 3.12, 2.68, 1.68, 0.66, "Employee Verification")
    add_node_box(slide, 3.12, 3.68, 1.68, 0.66, "Quota Gate")

    # Layer 3: n8n Orchestration & Semantic Cache
    add_card(slide, 5.35, 1.95, 4.78, 3.25, "3. n8n ORCHESTRATION & SEMANTIC CACHE", EMERALD_LIGHT, LAYER_GREEN, EMERALD, 1.8)
    add_node_box(slide, 5.62, 2.75, 1.80, 0.70, "1. Semantic Cache Check")
    add_node_box(slide, 8.48, 2.75, 1.42, 0.70, "Return Answer", CARD_GREEN, EMERALD, EMERALD_LIGHT, 12, 1.8)
    add_node_box(slide, 6.62, 3.92, 1.78, 0.80, "2. RAG AI Engine\n(LLM + Reranker + Vector DB)", font_size=10.5)
    add_node_box(slide, 8.68, 4.05, 1.22, 0.66, "Save to Cache")

    # Layer 4A: Knowledge Sources
    add_card(slide, 10.48, 1.48, 2.48, 2.28, "4. KNOWLEDGE SOURCES", PURPLE_LIGHT, LAYER_PURPLE, PURPLE, 1.8)
    add_node_box(slide, 10.72, 1.98, 2.00, 0.44, "Google Drive & SharePoint", font_size=11)
    add_node_box(slide, 10.72, 2.58, 2.00, 0.44, "Ingestion Pipeline", font_size=11)
    add_node_box(slide, 10.72, 3.18, 2.00, 0.44, "Vector Database", font_size=11)

    # Layer 4B: Ticketing
    add_card(slide, 10.48, 3.92, 2.48, 1.02, "TICKETING", AMBER_LIGHT, LAYER_AMBER, AMBER, 1.8)
    add_node_box(slide, 10.72, 4.35, 2.00, 0.46, "Jira Software Cloud", font_size=11.5)

    # Layer 5: Admin Portal, Analytics & Alerting
    add_card(slide, 0.38, 5.75, 12.58, 1.28, "5. ADMIN PORTAL, ANALYTICS & ALERTING", PURPLE_LIGHT, LAYER_PURPLE, INDIGO, 1.8)
    add_node_box(slide, 0.58, 6.26, 2.58, 0.56, "HR Agent Analytics & Admin UI", font_size=11.5)
    add_node_box(slide, 4.10, 6.26, 2.15, 0.56, "Alerting Service", font_size=11.5)
    add_node_box(slide, 7.20, 6.26, 2.15, 0.56, "MySQL / PostgreSQL", font_size=11.5)
    add_node_box(slide, 10.28, 6.26, 2.40, 0.56, "Audit Log", font_size=11.5)

    # --- Arrows ---
    # Employees -> Teams/Slack
    add_line_seg(slide, 1.47, 3.34, 0.025, 0.24, MUTED)
    add_arrow_head(slide, 1.42, 3.55, "down", MUTED)

    # Teams/Slack -> Employee Verification (Request)
    add_line_seg(slide, 2.38, 3.84, 0.38, 0.03, BLUE)
    add_line_seg(slide, 2.74, 3.00, 0.03, 0.87, BLUE)
    add_line_seg(slide, 2.74, 3.00, 0.30, 0.03, BLUE)
    add_arrow_head(slide, 3.00, 2.95, "right", BLUE)
    add_label(slide, 2.38, 3.60, 0.58, "Request", BLUE_LIGHT, 9)

    # Quota Gate -> Teams/Slack (Quota Exceeded)
    add_line_seg(slide, 2.48, 4.22, 0.64, 0.03, RED)
    add_arrow_head(slide, 2.39, 4.17, "left", RED)
    add_label(slide, 2.34, 4.29, 0.84, "Quota Exceeded", RED_LIGHT, 8.5)

    # Employee Verification -> Quota Gate
    add_line_seg(slide, 3.95, 3.34, 0.025, 0.24, MUTED)
    add_arrow_head(slide, 3.90, 3.55, "down", MUTED)

    # Quota Gate -> Semantic Cache Check (Authorized)
    add_line_seg(slide, 4.80, 4.02, 0.38, 0.03, BLUE)
    add_line_seg(slide, 5.16, 3.09, 0.03, 0.96, BLUE)
    add_line_seg(slide, 5.16, 3.09, 0.38, 0.03, BLUE)
    add_arrow_head(slide, 5.50, 3.04, "right", BLUE)
    add_label(slide, 4.80, 4.10, 0.72, "Authorized", BLUE_LIGHT, 9)

    # Semantic Cache -> Return Answer (Cache Hit)
    add_line_seg(slide, 7.42, 3.09, 0.96, 0.03, EMERALD)
    add_arrow_head(slide, 8.35, 3.04, "right", EMERALD)
    add_label(slide, 7.52, 2.86, 0.80, "Cache Hit", EMERALD_LIGHT, 9.5)

    # Semantic Cache -> RAG AI Engine (Cache Miss)
    add_line_seg(slide, 6.28, 3.45, 0.03, 0.88, BLUE)
    add_line_seg(slide, 6.28, 4.30, 0.24, 0.03, BLUE)
    add_arrow_head(slide, 6.50, 4.25, "right", BLUE)
    add_label(slide, 5.48, 3.75, 0.80, "Cache Miss", BLUE_LIGHT, 9)

    # Vector Database -> RAG AI Engine (Vector Search)
    add_line_seg(slide, 10.42, 3.40, 0.30, 0.025, PURPLE)
    add_line_seg(slide, 10.42, 3.40, 0.025, 0.40, PURPLE)
    add_line_seg(slide, 7.50, 3.78, 2.94, 0.025, PURPLE)
    add_line_seg(slide, 7.50, 3.78, 0.025, 0.06, PURPLE)
    add_arrow_head(slide, 7.45, 3.82, "down", PURPLE)
    add_label(slide, 7.62, 3.55, 0.82, "Vector Search", PURPLE_LIGHT, 8.5)

    # RAG AI Engine -> Save to Cache -> Return Answer
    add_line_seg(slide, 8.40, 4.32, 0.18, 0.03, MUTED)
    add_arrow_head(slide, 8.56, 4.27, "right", MUTED)
    add_line_seg(slide, 9.28, 3.54, 0.025, 0.51, MUTED)
    add_arrow_head(slide, 9.23, 3.46, "up", MUTED)

    # Return Answer -> Teams/Slack (Reply in Teams / Slack, routed cleanly outside left)
    add_line_seg(slide, 9.34, 1.42, 0.03, 1.33, EMERALD)
    add_line_seg(slide, 0.18, 1.42, 9.19, 0.03, EMERALD)
    add_line_seg(slide, 0.18, 1.42, 0.03, 2.64, EMERALD)
    add_line_seg(slide, 0.18, 4.03, 0.30, 0.03, EMERALD)
    add_arrow_head(slide, 0.45, 3.98, "right", EMERALD)
    add_label(slide, 4.20, 1.18, 1.80, "Reply in Teams / Slack", EMERALD_LIGHT, 10)

    # RAG AI Engine -> Jira Software Cloud (Insufficient Data / Raise Ticket, below Save to Cache)
    add_line_seg(slide, 7.55, 4.72, 0.03, 0.22, AMBER)
    add_line_seg(slide, 7.55, 4.91, 2.80, 0.03, AMBER)
    add_line_seg(slide, 10.32, 4.60, 0.03, 0.34, AMBER)
    add_line_seg(slide, 10.32, 4.60, 0.30, 0.03, AMBER)
    add_arrow_head(slide, 10.60, 4.55, "right", AMBER)
    add_label(slide, 8.25, 4.95, 1.95, "Insufficient Data / Raise Ticket", AMBER_LIGHT, 9)

    # Jira Software Cloud -> Return Answer (Ticket Key & URL)
    add_line_seg(slide, 10.22, 4.44, 0.50, 0.03, AMBER)
    add_line_seg(slide, 10.22, 3.09, 0.03, 1.38, AMBER)
    add_line_seg(slide, 10.00, 3.09, 0.25, 0.03, AMBER)
    add_arrow_head(slide, 9.91, 3.04, "left", AMBER)
    add_label(slide, 9.90, 3.58, 0.72, "Ticket Key & URL", AMBER_LIGHT, 8.5)

    # Knowledge Sources internal arrows
    add_line_seg(slide, 11.71, 2.42, 0.025, 0.08, PURPLE)
    add_arrow_head(slide, 11.66, 2.47, "down", PURPLE, 0.10)
    add_line_seg(slide, 11.71, 3.02, 0.025, 0.08, PURPLE)
    add_arrow_head(slide, 11.66, 3.07, "down", PURPLE, 0.10)

    # Admin UI -> Alerting Service
    add_line_seg(slide, 3.16, 6.53, 0.84, 0.03, MUTED)
    add_arrow_head(slide, 3.98, 6.48, "right", MUTED)

    # AI Gateway -> Database
    add_line_seg(slide, 3.95, 4.75, 0.025, 0.68, MUTED)
    add_line_seg(slide, 3.95, 5.41, 4.10, 0.025, MUTED)
    add_line_seg(slide, 8.03, 5.41, 0.025, 0.75, MUTED)
    add_arrow_head(slide, 7.98, 6.13, "down", MUTED)

    # Admin UI -> Database (routed cleanly below Alerting Service)
    add_line_seg(slide, 1.87, 6.82, 0.025, 0.12, MUTED)
    add_line_seg(slide, 1.87, 6.92, 6.18, 0.025, MUTED)
    add_line_seg(slide, 8.03, 6.88, 0.025, 0.06, MUTED)
    add_arrow_head(slide, 7.98, 6.82, "up", MUTED)

    # n8n Orchestration -> Audit Log & Jira -> Audit Log
    add_line_seg(slide, 9.15, 5.20, 0.025, 0.34, MUTED)
    add_line_seg(slide, 9.15, 5.52, 2.10, 0.025, MUTED)
    add_line_seg(slide, 11.23, 5.52, 0.025, 0.64, MUTED)
    add_arrow_head(slide, 11.18, 6.13, "down", MUTED)

    add_line_seg(slide, 11.71, 4.81, 0.025, 1.35, MUTED)
    add_arrow_head(slide, 11.66, 6.13, "down", MUTED)


def build_deck(output_path):
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # ------------------------------------------------------------------
    # SLIDE 1: TITLE SLIDE
    # ------------------------------------------------------------------
    s1 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s1)
    bar = s1.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(13.333), Inches(0.14))
    bar.fill.solid()
    bar.fill.fore_color.rgb = BLUE
    bar.line.fill.background()

    tb = s1.shapes.add_textbox(Inches(0.9), Inches(1.7), Inches(11.5), Inches(2.6))
    tf = tb.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = "TechyGeekHub (TGH) HR Agent"
    p.font.size = Pt(44)
    p.font.bold = True
    p.font.color.rgb = WHITE
    p.font.name = "Calibri"

    p2 = tf.add_paragraph()
    p2.text = "High-Level Architecture, LLM Cost Analysis, Capacity & Security"
    p2.font.size = Pt(22)
    p2.font.color.rgb = BLUE
    p2.font.name = "Calibri"
    p2.space_before = Pt(12)

    p3 = tf.add_paragraph()
    p3.text = "Executive Briefing (100% Editable)  |  Live n8n Stack & openrouter.ai/models Pricing"
    p3.font.size = Pt(14)
    p3.font.color.rgb = MUTED
    p3.font.name = "Calibri"
    p3.space_before = Pt(18)

    kpis = [
        ("~$13 – $25 / mo", "Est. Total Monthly TCO (10K Q&As)", EMERALD),
        ("816 – 3,205", "HR Q&As per $1 (Flash-Lite / Qwen)", BLUE),
        ("$0 / mo", "n8n Self-Hosted License Fee", PURPLE),
        ("6 / 6 Passed", "Playwright E2E Security Suite", AMBER),
    ]
    for i, (val, lbl, col) in enumerate(kpis):
        x = 0.9 + i * 2.95
        add_card(s1, x, 5.0, 2.75, 1.45, accent=col, border_color=col)
        ktb = s1.shapes.add_textbox(Inches(x + 0.2), Inches(5.2), Inches(2.35), Inches(1.1))
        ktf = ktb.text_frame
        ktf.word_wrap = True
        kp1 = ktf.paragraphs[0]
        kp1.text = val
        kp1.font.size = Pt(22)
        kp1.font.bold = True
        kp1.font.color.rgb = col
        kp1.font.name = "Calibri"
        kp2 = ktf.add_paragraph()
        kp2.text = lbl
        kp2.font.size = Pt(11.5)
        kp2.font.color.rgb = MUTED
        kp2.font.name = "Calibri"
        kp2.space_before = Pt(6)

    # ------------------------------------------------------------------
    # SLIDE 2: NATIVE EDITABLE HIGH-LEVEL ARCHITECTURE DIAGRAM
    # ------------------------------------------------------------------
    s_arch = prs.slides.add_slide(blank_layout)
    build_editable_architecture_slide(s_arch)

    # ------------------------------------------------------------------
    # SLIDE 3: LIVE n8n ARCHITECTURE & COMPONENTS
    # ------------------------------------------------------------------
    s2 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s2)
    add_header(s2, "1. Live n8n HR Agent Stack & Tools", "Audited directly from active n8n workflows (MWF_Teams_HR_Agent, SWF_RAG_VectorSearch, SWF_RAG_NotifyCustomer)", BLUE)

    add_card(s2, 0.6, 1.35, 3.85, 5.65, "Channels & Governance", BLUE)
    add_bullets(s2, 0.82, 1.9, 3.4, 4.9, [
        ("Microsoft Teams", "Primary employee chat channel (MWF_Teams_HR_Agent)"),
        ("Slack", "Secondary channel (MWF_Slack_HR_Agent)"),
        ("Quota Pre-Flight", "SWF_Check_Tokens checks daily msg & token limits before LLM call"),
        ("Breach & Reset Alerts", "MWF_Send_Alerts posts quota alerts & resets to Teams"),
        ("Admin Portal UI", "React + Express + MySQL 8.0 with Bulk CSV & RBAC"),
    ])

    add_card(s2, 4.75, 1.35, 3.85, 5.65, "AI Models & Vector Search", EMERALD)
    add_bullets(s2, 4.97, 1.9, 3.4, 4.9, [
        ("Chat LLMs", "Gemini 3.5 / 3.1 Flash-Lite, Nemotron 30B (:free), Groq Qwen 3.8 27B, Mistral Voxtral"),
        ("Voice", "Groq Whisper Large v3"),
        ("Embeddings", "Gemini Embedding-2 & Mistral Embed"),
        ("Reranker", "Cohere Reranker for policy precision"),
        ("Vector DB", "Pinecone (primary + qa_cache) + PostgreSQL pgvector option"),
    ])

    add_card(s2, 8.9, 1.35, 3.85, 5.65, "Ticketing, Docs & Hosting", PURPLE)
    add_bullets(s2, 9.12, 1.9, 3.4, 4.9, [
        ("Ticketing Tool", "Jira Software Cloud (SWF_RAG_NotifyCustomer auto-creates issues + attachments)"),
        ("CRM Case (Optional)", "Salesforce Case sub-workflow ([SWF] Create_Salesforce_Case)"),
        ("Doc Ingestion", "Google Drive & SharePoint (MWF_RAG-Ingestion)"),
        ("Orchestration", "Self-Hosted n8n on Hostinger VPS"),
        ("Container Stack", "tgh_hr_agent_ui + tgh_hr_mysql (Docker Compose)"),
    ])

    # ------------------------------------------------------------------
    # SLIDE 4: CHAT LLM COST & REQUEST CAPACITY (openrouter.ai/models)
    # ------------------------------------------------------------------
    s3 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s3)
    add_header(s3, "2. Chat LLM Cost & Q&A Capacity (openrouter.ai/models)", "Baseline: 1 HR RAG Q&A = 2,500 input tokens (prompt + policy chunks) + 400 output tokens = 2,900 tokens total", EMERALD)

    tbl3_shape = s3.shapes.add_table(12, 7, Inches(0.55), Inches(1.32), Inches(12.23), Inches(5.75))
    style_table(
        tbl3_shape.table,
        [3.65, 1.05, 1.25, 1.25, 1.55, 1.74, 1.74],
        ["Model (openrouter.ai/models)", "Context", "Input / 1M", "Output / 1M", "Cost / 1K Q&As", "Q&As per $1", "Q&As per $10"],
        [
            ["nvidia/nemotron-3-nano-omni-30b:free *", "256K", "$0.00", "$0.00", "$0.00", "Free Tier", "Free Tier"],
            ["qwen/qwen3-32b", "131K", "$0.08", "$0.28", "$0.31", "3,205", "32,051"],
            ["mistralai/voxtral-small-24b-2507 *", "32K", "$0.10", "$0.30", "$0.37", "2,702", "27,027"],
            ["google/gemini-2.5-flash-lite", "1M", "$0.10", "$0.40", "$0.41", "2,439", "24,390"],
            ["openai/gpt-4o-mini", "128K", "$0.15", "$0.60", "$0.62", "1,626", "16,260"],
            ["google/gemini-3.1-flash-lite *", "1M", "$0.25", "$1.50", "$1.23", "816", "8,163"],
            ["openai/gpt-4.1-mini", "1M", "$0.40", "$1.60", "$1.64", "609", "6,097"],
            ["google/gemini-3.5-flash-lite *", "1M", "$0.30", "$2.50", "$1.75", "571", "5,714"],
            ["meta-llama/llama-3.3-70b-instruct", "131K", "$0.59", "$0.79", "$1.79", "558", "5,583"],
            ["google/gemini-3.1-pro-preview", "1M", "$2.00", "$12.00", "$9.80", "102", "1,020"],
            ["openai/gpt-4o", "128K", "$2.50", "$10.00", "$10.25", "97", "975"],
        ],
        font_size=10.5,
        header_bg=BLUE,
    )

    note3 = s3.shapes.add_textbox(Inches(0.55), Inches(7.12), Inches(12.2), Inches(0.3))
    np3 = note3.text_frame.paragraphs[0]
    np3.text = "* Currently configured in your n8n workflows. 'Per 1M tokens' is a billing rate (not a 1M usage cap) across all LLM providers."
    np3.font.size = Pt(10.5)
    np3.font.color.rgb = MUTED
    np3.font.name = "Calibri"

    # ------------------------------------------------------------------
    # SLIDE 5: EMBEDDING MODELS, VECTOR DB & TICKETING TOOLS
    # ------------------------------------------------------------------
    s4 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s4)
    add_header(s4, "3. Embeddings, Vector Databases & Ticketing Tools", "Live openrouter.ai/models embedding rates (50 tokens/query; 1,000 HR pages ≈ 500K tokens) + infrastructure tools", PURPLE)

    tbl4_shape = s4.shapes.add_table(8, 5, Inches(0.55), Inches(1.35), Inches(7.7), Inches(4.5))
    style_table(
        tbl4_shape.table,
        [2.9, 0.9, 1.25, 1.35, 1.3],
        ["Embedding Model", "Ctx", "Price / 1M", "1K Pages", "Queries / $1"],
        [
            ["nvidia/nemotron-3.5-embed:free", "32K", "$0.00", "$0.00", "Free Tier"],
            ["openai/text-embedding-3-small", "8K", "$0.02", "$0.01", "1,000,000"],
            ["cohere/embed-5-fast", "128K", "$0.08", "$0.04", "250,000"],
            ["mistralai/mistral-embed-2312 *", "8K", "$0.10", "$0.05", "200,000"],
            ["openai/text-embedding-3-large", "8K", "$0.13", "$0.065", "153,846"],
            ["google/gemini-embedding-001", "20K", "$0.15", "$0.075", "133,333"],
            ["google/gemini-embedding-2 *", "8K", "$0.20", "$0.10", "100,000"],
        ],
        font_size=10.5,
        header_bg=PURPLE,
    )

    add_card(s4, 8.5, 1.35, 4.28, 5.65, "Vector DB, Reranker & Ticketing", AMBER)
    add_bullets(s4, 8.72, 1.9, 3.85, 4.9, [
        ("Pinecone Vector DB *", "Starter: $0/mo (2 GB); Standard: $50/mo min"),
        ("PostgreSQL pgvector *", "$0/mo (self-hosted alternative in MWF_RAG-Ingestion)"),
        ("Cohere Reranker *", "Free trial (1,000 calls/mo) or ~$2 / 1K searches"),
        ("Jira Software Cloud *", "Free up to 10 HR/IT agents ($0/mo); Standard ~$7.53/agent/mo"),
        ("Teams / Slack / Drive", "$0 incremental (included in M365 / Workspace)"),
    ], font_size=12)

    # ------------------------------------------------------------------
    # SLIDE 6: HOSTINGER n8n VPS & PER-PERSON QUOTA ECONOMICS
    # ------------------------------------------------------------------
    s5 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s5)
    add_header(s5, "4. Hostinger n8n VPS Hosting & Per-Person Quota Economics", "Self-hosted n8n Community Edition ($0 license) + fair per-employee daily quotas prevent runaway spend", AMBER)

    tbl5_shape = s5.shapes.add_table(4, 6, Inches(0.55), Inches(1.35), Inches(12.23), Inches(2.2))
    style_table(
        tbl5_shape.table,
        [2.3, 2.7, 1.65, 1.65, 1.85, 2.08],
        ["Hostinger VPS Plan", "Specs", "Global Intro", "Global Renewal", "India Intro (+GST)", "Recommended Workload"],
        [
            ["KVM 1", "1 vCPU, 4 GB RAM, 50 GB NVMe", "$6.49 / mo", "$11.99 / mo", "₹599 / mo (Renews ₹999)", "Light testing / small webhooks"],
            ["KVM 2 (Recommended)", "2 vCPU, 8 GB RAM, 100 GB NVMe", "$8.99 / mo", "$14.99 / mo", "₹779 / mo (Renews ₹1,199)", "Production n8n + HR UI + MySQL"],
            ["KVM 4", "4 vCPU, 16 GB RAM, 200 GB NVMe", "$12.99 / mo", "$28.99 / mo", "₹1,099 / mo (Renews ₹2,399)", "High-concurrency scaling"],
        ],
        font_size=10.5,
        header_bg=AMBER,
    )

    add_card(s5, 0.55, 3.85, 5.95, 3.15, "Per-Person Monthly Quota (5 req/day Default)", EMERALD)
    add_bullets(s5, 0.77, 4.4, 5.5, 2.4, [
        ("Monthly Allowance", "5 req/day = 110 req/mo (22 workdays) to 150 req/mo (30 days)"),
        ("Cost per Active User", "~$0.05/mo (Gemini 2.5 Flash-Lite) to ~$0.18/mo (Gemini 3.1 Flash-Lite)"),
        ("100–250 Employees", "$10/mo AI budget supports ~81–243 Q&As/person/mo"),
        ("Single-User Isolation", "SWF_Check_Tokens stops 1 user at 25K tok/day; others stay online"),
    ], font_size=12)

    add_card(s5, 6.83, 3.85, 5.95, 3.15, "Sample All-In Monthly TCO (10,000 Q&As/mo)", BLUE)
    add_bullets(s5, 7.05, 4.4, 5.5, 2.4, [
        ("LLM (Gemini 3.1 Flash-Lite)", "$12.25 / mo (or $4.10/mo on Gemini 2.5 Flash-Lite)"),
        ("Embeddings (Gemini / OpenAI)", "$0.10 – $0.20 / mo"),
        ("Vector DB & Ticketing", "$0 / mo (Pinecone Starter + Jira Free ≤10 agents)"),
        ("Hostinger KVM 2 + n8n", "$8.99 / mo intro ($14.99 / mo renewal) | n8n License: $0"),
        ("Total Monthly Bill", "~$21.34 / mo (~$13.19/mo on 2.5 Flash-Lite) vs $500–$1,500 SaaS"),
    ], font_size=12)

    # ------------------------------------------------------------------
    # SLIDE 7: SECURITY & GOVERNANCE POSTURE
    # ------------------------------------------------------------------
    s6 = prs.slides.add_slide(blank_layout)
    set_slide_bg(s6)
    add_header(s6, "5. Security & Governance Posture (Verified E2E)", "Hardened authentication, server-side RBAC, injection protection, and automated Playwright verification", EMERALD)

    add_card(s6, 0.55, 1.35, 5.95, 2.75, "Identity, Tokens & Server-Side RBAC", BLUE)
    add_bullets(s6, 0.77, 1.9, 5.5, 2.0, [
        ("Domain Lock", "@techygeekhub.com only; 6-Digit Email OTP; public signup disabled"),
        ("HMAC-SHA256 Tokens", "24h signed tokens verified with timing-safe comparison"),
        ("Admin RBAC Enforcement", "All Admin & Quota write APIs return 401/403 to non-admins"),
        ("Tamper Neutralization", "verify-session refreshes authoritative DB role on reload"),
    ], font_size=12)

    add_card(s6, 6.83, 1.35, 5.95, 2.75, "Data, Injection & Cost Guardrails", PURPLE)
    add_bullets(s6, 7.05, 1.9, 5.5, 2.0, [
        ("SQL Injection Safe", "Parameterized MySQL queries (server.js) & PDO (auth.php)"),
        ("XSS Sanitized", "React escapes search & Bulk CSV inputs automatically"),
        ("Random Provision Hashes", "32-byte random secrets replace static default passwords"),
        ("Cost Guardrails", "SWF_Check_Tokens + isolated per-user resets + Teams alerts"),
    ], font_size=12)

    add_card(s6, 0.55, 4.35, 12.23, 2.65, "Verification & Production Deployment Checklist", EMERALD)
    add_bullets(s6, 0.77, 4.9, 11.8, 1.9, [
        ("Playwright E2E Suite", "6/6 security & functional tests passed (Auth gate, 403 domain block, 401/403 RBAC, localStorage tamper neutralization, Bulk CSV + XSS, Quota isolation)"),
        ("VPS Deployment Checklist", "Set persistent AUTH_SECRET in docker-compose.yml / .env; keep all LLM, Pinecone, and Jira API keys inside n8n's encrypted Credential Store"),
    ], font_size=12.5)

    prs.save(output_path)
    print(f"Saved 100% editable presentation to: {output_path}")


if __name__ == "__main__":
    out = os.path.join(os.path.dirname(__file__), "TGH_HR_Agent_CEO_Presentation.pptx")
    build_deck(out)
