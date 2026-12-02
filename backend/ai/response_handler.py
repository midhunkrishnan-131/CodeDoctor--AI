"""
CodeDoctor AI - Response Handler
Parses AI markdown output, extracts Python code blocks, validates logic constraints.
"""
import re
from typing import Dict, Any, List, Optional

def _strip_surrounding_blank_lines(source: str) -> str:
    """Drop blank lines around a code block without removing indentation."""
    lines = source.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    start = 0
    end = len(lines)
    while start < end and lines[start].strip() == "":
        start += 1
    while end > start and lines[end - 1].strip() == "":
        end -= 1
    return "\n".join(lines[start:end])


def _is_fence_delimiter(line: str) -> bool:
    return bool(re.match(r"^\s*```", line))


def extract_python_code(markdown_text: str) -> Optional[str]:
    """Extract the primary python code block from markdown response."""
    if not markdown_text:
        return None
    python_blocks = re.findall(
        r"```(?:python\d*|py)\s*\n([\s\S]*?)```",
        markdown_text,
        re.IGNORECASE,
    )
    if python_blocks:
        # Sort by length and pick the most complete implementation.
        sorted_blocks = sorted(
            (
                block
                for block in (_strip_surrounding_blank_lines(b) for b in python_blocks)
                if block
            ),
            key=len,
            reverse=True,
        )
        if sorted_blocks:
            return sorted_blocks[0]

    generic_blocks = re.findall(r"```\s*\n([\s\S]*?)```", markdown_text)
    for b in generic_blocks:
        content = _strip_surrounding_blank_lines(b)
        if "def " in content or "import " in content or "return " in content:
            return content
    return None

def parse_diagnosis_response(raw_text: str, mode: str) -> Dict[str, Any]:
    """Structure the diagnosis response into sections based on mode."""
    cleaned_text = raw_text.strip()
    code_snippet = extract_python_code(cleaned_text)
    
    # If mode is logic_suggestion and AI leaked complete code, flag it or suppress
    is_logic_mode = "logic" in mode.lower()
    
    sections = []
    current_section = {"title": "Overview", "content": ""}
    
    in_fence = False
    for line in cleaned_text.splitlines():
        if _is_fence_delimiter(line):
            in_fence = not in_fence
            current_section["content"] += line + "\n"
            continue

        # Python comments and sample headings inside a fence are code, not sections.
        heading_match = None if in_fence else re.match(r"^(#{1,3})\s+(.+)$", line)
        if heading_match:
            if current_section["content"].strip():
                sections.append(current_section)
            current_section = {
                "title": heading_match.group(2).strip(),
                "content": ""
            }
        else:
            current_section["content"] += line + "\n"
            
    if current_section["content"].strip():
        sections.append(current_section)
        
    return {
        "raw_text": cleaned_text,
        "mode": mode,
        "sections": sections,
        "extracted_code": code_snippet if not is_logic_mode else None,
        "has_corrected_code": bool(code_snippet and not is_logic_mode),
        "is_logic_mode": is_logic_mode
    }
