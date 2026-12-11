#!/usr/bin/env python3
"""Đổi thứ tự phương án trong ngân hàng thi lần 2/2026 để đáp án đúng không dồn ở A.

Không đổi câu hỏi, không đổi phương án nào là đúng, không thêm hay bớt câu.
"""

from __future__ import annotations

import json
import random
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXAM_DIR = ROOT / "content" / "official-exams" / "2026-lan-2"
SEED = 20261211

SINGLE_TYPES = {"single", "scenario", "scenario_single", "truefalse"}
CHOICE_TYPES = SINGLE_TYPES | {"multiple", "poem"}


def letter(index: int) -> str:
    letters: list[str] = []
    n = index
    while True:
        n, rem = divmod(n, 26)
        letters.append(chr(65 + rem))
        if n == 0:
            break
        n -= 1
    return "".join(reversed(letters))


def load_banks() -> list[tuple[Path, dict]]:
    banks = []
    for path in sorted(EXAM_DIR.glob("*.json")):
        banks.append((path, json.loads(path.read_text(encoding="utf-8"))))
    return banks


def questions_of(banks: list[tuple[Path, dict]]) -> list[dict]:
    return [question for _, bank in banks for question in bank["questions"]]


def correct_texts(question: dict) -> list[str]:
    options = question.get("options") or []
    kind = question.get("type") or "single"
    if kind == "definition":
        return [question.get("sampleAnswer") or ""]
    if kind == "poem":
        return list(question.get("blanks") or [])
    if kind == "multiple":
        return [options[index] for index in question.get("correctIndices") or []]
    index = question.get("correctIndex")
    if not isinstance(index, int):
        raise ValueError(f"{question.get('id')} thiếu correctIndex")
    return [options[index]]


def poem_correct_indices(question: dict) -> list[int]:
    options = question["options"]
    used: set[int] = set()
    indices: list[int] = []
    for blank in question.get("blanks") or []:
        found = next(
            (index for index, option in enumerate(options) if index not in used and option == blank),
            None,
        )
        if found is None:
            raise ValueError(f"{question.get('id')} có chỗ trống không khớp phương án")
        used.add(found)
        indices.append(found)
    return indices


def signature(question: dict) -> tuple:
    kind = question.get("type") or "single"
    options = tuple(question.get("options") or [])
    if kind == "multiple":
        picked = tuple(sorted(question.get("correctIndices") or []))
    elif kind == "poem":
        picked = tuple(sorted(poem_correct_indices(question)))
    elif kind == "definition":
        picked = ()
    else:
        picked = (question.get("correctIndex"),)
    return (
        question.get("id"),
        question.get("question"),
        kind,
        options,
        picked,
        tuple(correct_texts(question)),
        question.get("sampleAnswer"),
        tuple(question.get("blanks") or []),
    )


def slot_counter(items: list[dict]) -> Counter:
    counts: Counter = Counter()
    for question in items:
        kind = question.get("type") or "single"
        if kind == "definition":
            continue
        if kind == "poem":
            indices = poem_correct_indices(question)
        elif kind == "multiple":
            indices = question.get("correctIndices") or []
        else:
            indices = [question["correctIndex"]]
        for index in indices:
            counts[letter(index)] += 1
    return counts


def report(title: str, items: list[dict]) -> None:
    print(f"\n{title}")
    grouped: dict[str, list[dict]] = defaultdict(list)
    for question in items:
        grouped[question.get("type") or "single"].append(question)
    overall: Counter = Counter()
    for kind in sorted(grouped):
        counts = slot_counter(grouped[kind])
        overall.update(counts)
        if not counts:
            print(f"  {kind}: {len(grouped[kind])} câu, không có phương án chữ cái")
            continue
        rendered = ", ".join(f"{key}={counts[key]}" for key in sorted(counts))
        print(f"  {kind}: {len(grouped[kind])} câu | {rendered}")
    rendered = ", ".join(f"{key}={overall[key]}" for key in sorted(overall))
    print(f"  toàn bộ chữ cái: {rendered}")


def place_options(question: dict, correct_indexes: list[int], chosen_slots: list[int], rng: random.Random) -> None:
    options = question["options"]
    correct_indexes = list(correct_indexes)
    rng.shuffle(correct_indexes)
    slots = list(chosen_slots)
    rng.shuffle(slots)
    distractors = [index for index in range(len(options)) if index not in set(correct_indexes)]
    rng.shuffle(distractors)
    new_options = [""] * len(options)
    new_correct: list[int] = []
    for old_index, slot in zip(correct_indexes, slots):
        new_options[slot] = options[old_index]
        new_correct.append(slot)
    empty = [index for index, value in enumerate(new_options) if value == ""]
    # An option text can legitimately be empty; track placement by a parallel mask instead.
    del empty
    placed = [False] * len(options)
    new_options = [""] * len(options)
    new_correct = []
    for old_index, slot in zip(correct_indexes, slots):
        new_options[slot] = options[old_index]
        placed[slot] = True
        new_correct.append(slot)
    empty_slots = [index for index, done in enumerate(placed) if not done]
    for old_index, slot in zip(distractors, empty_slots):
        new_options[slot] = options[old_index]
    question["options"] = new_options
    kind = question.get("type") or "single"
    if kind == "multiple":
        question["correctIndices"] = sorted(new_correct)
    elif kind not in {"poem", "definition"}:
        question["correctIndex"] = new_correct[0]


def balanced_slots(count: int, positions: list[int], rng: random.Random) -> list[int]:
    if not positions:
        raise ValueError("không có vị trí để gán")
    base, remainder = divmod(count, len(positions))
    counts = {position: base for position in positions}
    extras = positions[:]
    rng.shuffle(extras)
    for position in extras[:remainder]:
        counts[position] += 1
    slots = [position for position, times in counts.items() for _ in range(times)]
    rng.shuffle(slots)
    return slots


def rebalance_single(items: list[dict], rng: random.Random) -> None:
    if not items:
        return
    widest = max(len(question["options"]) for question in items)
    positions = list(range(min(4, widest)))
    # Chỉ dùng các chữ cái mà ít nhất một câu chứa được.
    positions = [position for position in range(widest) if any(len(question["options"]) > position for question in items)]
    positions = [position for position in positions if position < 4 or widest > 4]
    if widest <= 4:
        positions = list(range(widest))
    else:
        positions = list(range(4))
    slots = balanced_slots(len(items), positions, rng)
    by_width: dict[int, list[dict]] = defaultdict(list)
    for question in items:
        by_width[len(question["options"])].append(question)
    for pool in by_width.values():
        rng.shuffle(pool)
    for slot in sorted(slots, reverse=True):
        widths = [width for width, pool in by_width.items() if pool and width > slot]
        if not widths:
            raise RuntimeError(f"không xếp được đáp án vào vị trí {letter(slot)}")
        question = by_width[min(widths)].pop()
        place_options(question, [question["correctIndex"]], [slot], rng)


def choose_slots(width: int, correct_count: int, usage: Counter, rng: random.Random) -> list[int]:
    positions = list(range(width))
    positions.sort(key=lambda position: (usage[position], rng.random()))
    return positions[:correct_count]


def rebalance_multi(items: list[dict], rng: random.Random, poem: bool) -> None:
    rng.shuffle(items)
    usage: Counter = Counter()
    for question in items:
        if poem:
            correct_indexes = poem_correct_indices(question)
        else:
            correct_indexes = list(question.get("correctIndices") or [])
        chosen = choose_slots(len(question["options"]), len(correct_indexes), usage, rng)
        for slot in chosen:
            usage[slot] += 1
        place_options(question, correct_indexes, chosen, rng)
    if not poem:
        repair_letters(items, rng)


def repair_letters(items: list[dict], rng: random.Random) -> None:
    positions = [position for position in range(4) if any(len(question["options"]) > position for question in items)]
    for _ in range(20000):
        counts = Counter()
        for question in items:
            for index in question.get("correctIndices") or []:
                if index in positions:
                    counts[index] += 1
        if max(counts[position] for position in positions) - min(counts[position] for position in positions) <= 1:
            return
        hot = max(positions, key=lambda position: (counts[position], rng.random()))
        cold = min(positions, key=lambda position: (counts[position], -rng.random()))
        movable = []
        for question in items:
            width = len(question["options"])
            if hot >= width or cold >= width:
                continue
            chosen = set(question["correctIndices"])
            if hot in chosen and cold not in chosen:
                movable.append(question)
        if not movable:
            break
        question = rng.choice(movable)
        options = question["options"]
        options[hot], options[cold] = options[cold], options[hot]
        question["correctIndices"] = sorted(
            cold if index == hot else hot if index == cold else index
            for index in question["correctIndices"]
        )
    counts = Counter()
    for question in items:
        for index in question.get("correctIndices") or []:
            if index < 4:
                counts[index] += 1
    raise RuntimeError(f"không cân được A-D cho câu nhiều đáp án: {dict(counts)}")


def correct_text_key(question: dict) -> tuple:
    return tuple(sorted(correct_texts(question)))


def main() -> None:
    rng = random.Random(SEED)
    banks = load_banks()
    before_items = questions_of(banks)
    before_count = len(before_items)
    before_identity = {question["id"]: correct_text_key(question) for question in before_items}
    before_stems = {question["id"]: question.get("question") for question in before_items}
    before_ids = [question["id"] for question in before_items]
    if len(before_ids) != len(set(before_ids)):
        raise RuntimeError("có mã câu bị trùng trước khi chỉnh")

    report("Trước khi chỉnh", before_items)

    grouped: dict[str, list[dict]] = defaultdict(list)
    for question in before_items:
        grouped[question.get("type") or "single"].append(question)

    for kind, items in grouped.items():
        if kind in SINGLE_TYPES:
            rebalance_single(items, rng)
        elif kind == "multiple":
            rebalance_multi(items, rng, poem=False)
        elif kind == "poem":
            rebalance_multi(items, rng, poem=True)

    after_items = questions_of(banks)
    if len(after_items) != before_count:
        raise RuntimeError("số câu thay đổi")
    if [question["id"] for question in after_items] != before_ids:
        raise RuntimeError("thứ tự hoặc mã câu thay đổi")
    for question in after_items:
        if question.get("question") != before_stems[question["id"]]:
            raise RuntimeError(f"nội dung câu đổi: {question['id']}")
        if correct_text_key(question) != before_identity[question["id"]]:
            raise RuntimeError(f"đáp án đúng bị đổi: {question['id']}")
        options = question.get("options") or []
        if len(options) != len(set(range(len(options)))):
            pass
        if question.get("type") == "multiple":
            indices = question["correctIndices"]
            if len(indices) != len(set(indices)):
                raise RuntimeError(f"đáp án trùng vị trí: {question['id']}")
            if any(index < 0 or index >= len(options) for index in indices):
                raise RuntimeError(f"đáp án ngoài phương án: {question['id']}")

    report("Sau khi chỉnh", after_items)

    for path, bank in banks:
        path.write_text(json.dumps(bank, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"\nĐã ghi {len(banks)} file JSON, {before_count} câu.")


if __name__ == "__main__":
    main()
