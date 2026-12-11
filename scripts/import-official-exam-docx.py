#!/usr/bin/env python3
"""Đọc đề Word kỳ thi lần 2/2026 và ghi JSON theo schema ExamBankFile hiện có.

Chỉ ghi câu trong Phần III tách được loại, phương án và đáp án. Câu không có
đủ các phần đó được báo tên file và số câu, không được điền nội dung giả.
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
EXAM_DIR = ROOT / "content" / "official-exams" / "2026-lan-2"
W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"

PAPERS = [
    ("01_Tu_Ve_Dai_Nau_Len_Lam_1.docx", "nau", "brown", "brown-lesson-01"),
    ("02_Lam_Dai_Nhat_Cap.docx", "lam-1", "blue", "blue-lesson-01"),
    ("03_Lam_Dai_Nhi_Cap.docx", "lam-2", "blue", "blue-lesson-02"),
    ("04_Lam_Dai_Tam_Cap.docx", "lam-3", "blue", "blue-lesson-03"),
    ("05_Lam_Dai_Tu_Cap.docx", "lam-4", "blue", "blue-lesson-04"),
    ("06_Luc_Dai_Nhat_Cap.docx", "luc-1", "green", "green-lesson-01"),
    ("07_Luc_Dai_Nhi_Cap.docx", "luc-2", "green", "green-lesson-02"),
    ("08_Luc_Dai_Tam_Cap.docx", "luc-3", "green", "green-lesson-03"),
    ("09_Luc_Dai_Tu_Cap.docx", "luc-4", "green", "green-lesson-04"),
    ("10_Hong_Dai_Nhat_Cap.docx", "hong-1", "red", "red-lesson-01"),
    ("11_Hong_Dai_Nhi_Cap.docx", "hong-2", "red", "red-lesson-02"),
    ("12_Hong_Dai_Tam_Cap.docx", "hong-3", "red", "red-lesson-03"),
    ("13_Hong_Dai_Tu_Cap.docx", "hong-4", "red", "red-lesson-04"),
]

TYPE_LABELS = [
    ("Chọn nhiều đáp án đúng", "multiple"),
    ("Chọn một đáp án đúng", "single"),
    ("Tự viết định nghĩa ngắn", "definition"),
    ("Điền câu thơ Lời thiệu", "poem"),
    ("Chọn Đúng / Sai", "truefalse"),
    ("Tình huống ứng xử võ đạo", "scenario"),
]

HEADING_RE = re.compile(r"^Câu\s+(\d+)\.\s*(.*)$")
OPTION_RE = re.compile(r"^(?:☐\s*)?([A-Z]{1,3})\.\s+(.+)$")
HEADER_COUNT_RE = re.compile(r"Tổng số câu hỏi trong ngân hàng:\s*(\d+)")
META_ID_RE = re.compile(r"Mã câu:\s*(\S+)")
META_SOURCE_RE = re.compile(r"Câu lý thuyết gốc:\s*(.*?)\s*(?:\|\s*Mã câu:|$)")
THRESHOLD_RE = re.compile(r"khớp từ\s+(\d+)\s*%")
ANSWER_RE = re.compile(
    r"^Đáp án đúng(?:\s*\(\d+\s*phương án\))?\s*:\s*(.+)$"
)


def nfc(value: str) -> str:
    return unicodedata.normalize("NFC", value).strip()


def paragraphs(docx_path: Path) -> list[str]:
    with zipfile.ZipFile(docx_path) as archive:
        root = ET.fromstring(archive.read("word/document.xml"))
    lines: list[str] = []
    for paragraph in root.iter(f"{W_NS}p"):
        text = nfc("".join(node.text or "" for node in paragraph.iter(f"{W_NS}t")))
        if text:
            lines.append(text)
    return lines


def split_type(rest: str) -> tuple[str | None, str]:
    if not rest.startswith("["):
        return None, nfc(rest)
    body = rest[1:]
    closing = body.find("]")
    label = body if closing < 0 else body[:closing]
    prompt = "" if closing < 0 else body[closing + 1 :]
    for known, kind in TYPE_LABELS:
        if label.startswith(known):
            leftover = label[len(known) :].strip(" ]")
            prompt = nfc(f"{leftover} {prompt}")
            return kind, prompt
    return None, nfc(rest)


def answer_letters(value: str) -> list[str]:
    value = value.split("(")[0]
    letters = [part.strip() for part in value.split(",") if part.strip()]
    if not letters or any(not re.fullmatch(r"[A-Z]{1,3}", letter) for letter in letters):
        raise ValueError(f"dòng đáp án không phải danh sách chữ cái: {value}")
    return letters


class QuestionError(Exception):
    pass


class IncompleteQuestion(QuestionError):
    """Câu trong Word không có đủ đáp án hoặc phương án."""


def parse_question(block: list[str], rank_id: str, belt_id: str, lesson_id: str) -> dict:
    heading = HEADING_RE.match(block[0])
    if not heading:
        raise QuestionError("không nhận ra tiêu đề câu")

    number = int(heading.group(1))
    kind, prompt = split_type(heading.group(2))
    options: list[tuple[str, str]] = []
    explanation: list[str] = []
    reading_explanation = False
    sample_answer = ""
    threshold: float | None = None
    letters: list[str] | None = None
    source = ""
    question_id = ""

    for line in block[1:]:
        if "Mã câu:" in line and META_ID_RE.search(line):
            question_id = META_ID_RE.search(line).group(1)
            source_match = META_SOURCE_RE.search(line)
            source = nfc(source_match.group(1)) if source_match else ""
            reading_explanation = False
            continue

        if line.startswith("Giải thích đáp án"):
            rest = line.split(":", 1)[1].strip() if ":" in line else line.removeprefix("Giải thích đáp án").strip()
            if rest:
                explanation.append(nfc(rest))
            reading_explanation = True
            continue

        if line.startswith("Toàn văn lời thiệu"):
            rest = line.split(":", 1)[1].strip() if ":" in line else ""
            if rest:
                explanation.append(nfc(rest))
            reading_explanation = True
            continue

        if line.startswith("Yêu cầu chấm điểm:"):
            found = THRESHOLD_RE.search(line)
            if found:
                threshold = int(found.group(1)) / 100
            reading_explanation = False
            continue

        if line.startswith("Đáp án tham khảo:"):
            sample_answer = nfc(line.split(":", 1)[1])
            reading_explanation = False
            continue

        answer = ANSWER_RE.match(line)
        if answer:
            letters = answer_letters(answer.group(1))
            reading_explanation = False
            continue

        option = OPTION_RE.match(line)
        if option:
            options.append((option.group(1), nfc(option.group(2))))
            reading_explanation = False
            continue

        if line.startswith((
            "Nội dung bài thiệu:",
            "Các câu thơ lựa chọn",
            "Chi tiết câu thơ đúng",
            "Các phương án xử lý:",
            "• Chỗ trống",
        )):
            reading_explanation = False
            continue

        if reading_explanation:
            explanation.append(line)
            continue
        if options:
            label, text = options[-1]
            options[-1] = (label, nfc(f"{text} {line}"))
            continue
        prompt = nfc(f"{prompt} {line}") if prompt else line

    if kind is None:
        if sample_answer:
            kind = "definition"
        elif letters and len(letters) > 1:
            kind = "multiple"
        elif letters:
            kind = "single"

    if kind == "poem" or (letters is None and not sample_answer):
        raise IncompleteQuestion("không có phương án và đáp án để chấm")

    if letters and len(letters) > 1 and kind == "single":
        kind = "multiple"

    if not question_id:
        question_id = f"{rank_id}-2026-{number:02d}"

    option_texts = [text for _, text in options]
    question: dict = {
        "id": question_id,
        "lessonId": lesson_id,
        "number": number,
        "type": kind,
        "question": prompt,
        "options": option_texts,
        "rankId": rank_id,
        "beltId": belt_id,
    }
    if source:
        question["sourceQuestion"] = source
    if explanation:
        question["explanation"] = "\n".join(explanation)

    if kind == "definition":
        if not sample_answer:
            raise QuestionError("thiếu đáp án tham khảo")
        question["options"] = []
        question["sampleAnswer"] = sample_answer
        if threshold is not None:
            question["matchThreshold"] = threshold
        return ordered(question)

    if not letters:
        raise IncompleteQuestion("thiếu đáp án")
    if len(option_texts) < 2:
        raise IncompleteQuestion("thiếu phương án")
    by_letter: dict[str, int] = {}
    for index, (label, _) in enumerate(options):
        by_letter.setdefault(label, index)
    missing = [letter for letter in letters if letter not in by_letter]
    if missing:
        raise QuestionError(f"đáp án {', '.join(missing)} không có trong phương án")

    indices = [by_letter[letter] for letter in letters]
    if kind == "multiple":
        question["correctIndices"] = indices
    else:
        question["correctIndex"] = indices[0]
    return ordered(question)


def ordered(question: dict) -> dict:
    keys = [
        "id",
        "lessonId",
        "number",
        "type",
        "question",
        "options",
        "correctIndex",
        "correctIndices",
        "sampleAnswer",
        "matchThreshold",
        "explanation",
        "sourceQuestion",
        "rankId",
        "beltId",
    ]
    return {key: question[key] for key in keys if key in question}


def question_blocks(lines: list[str]) -> tuple[int | None, list[list[str]]]:
    try:
        start = next(index for index, line in enumerate(lines) if line.startswith("Phần III."))
    except StopIteration as error:
        raise QuestionError("không thấy Phần III") from error
    end = next((index for index, line in enumerate(lines) if line.startswith("Phần IV.")), len(lines))
    declared = next(
        (int(match.group(1)) for line in lines if (match := HEADER_COUNT_RE.search(line))),
        None,
    )
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in lines[start + 1 : end]:
        if HEADING_RE.match(line):
            if current:
                blocks.append(current)
            current = [line]
        elif current:
            current.append(line)
    if current:
        blocks.append(current)
    return declared, blocks


def import_paper(
    file_name: str, rank_id: str, belt_id: str, lesson_id: str
) -> tuple[dict, list[str], list[str], int]:
    declared, blocks = question_blocks(paragraphs(EXAM_DIR / file_name))
    questions: list[dict] = []
    failures: list[str] = []
    incomplete: list[str] = []
    seen_ids: set[str] = set()

    for block in blocks:
        heading = HEADING_RE.match(block[0])
        title = f"Câu {heading.group(1)}" if heading else block[0][:40]
        try:
            question = parse_question(block, rank_id, belt_id, lesson_id)
        except IncompleteQuestion as error:
            incomplete.append(f"{file_name} {title}: {error}")
            continue
        except (QuestionError, ValueError) as error:
            failures.append(f"{file_name} {title}: {error}")
            continue
        if question["id"] in seen_ids:
            failures.append(f"{file_name} {title}: mã câu trùng {question['id']}")
            continue
        seen_ids.add(question["id"])
        questions.append(question)

    bank = {
        "rankId": rank_id,
        "beltId": belt_id,
        "lessonId": lesson_id,
        "questions": questions,
    }
    return bank, failures, incomplete, declared or 0


def main() -> int:
    failures: list[str] = []
    incomplete: list[str] = []
    for file_name, rank_id, belt_id, lesson_id in PAPERS:
        bank, paper_failures, paper_incomplete, declared = import_paper(
            file_name, rank_id, belt_id, lesson_id
        )
        failures.extend(paper_failures)
        incomplete.extend(paper_incomplete)
        if not bank["questions"]:
            print(f"{rank_id}: không có câu hợp lệ, không ghi JSON", file=sys.stderr)
            continue
        target = EXAM_DIR / f"{rank_id}.json"
        target.write_text(json.dumps(bank, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{rank_id}: {len(bank['questions'])} câu (đầu đề ghi {declared})")

    if incomplete:
        print("\nBỏ qua câu không có đáp án trong Word:", file=sys.stderr)
        for item in incomplete:
            print(f"- {item}", file=sys.stderr)
    if failures:
        print("\nDừng vì không tách được câu:", file=sys.stderr)
        for failure in failures:
            print(f"- {failure}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
