"""Answers dashboard questions using Gemini, grounded in sample_data.xlsx."""
import json
import os

from google import genai
from google.genai import types

MODEL_NAME = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")

SYSTEM_INSTRUCTION = (
    "You are a data analyst assistant embedded in an internal Enterprise "
    "Projects & Workforce Dashboard. Answer questions using ONLY the JSON "
    "data provided in each message, which comes directly from the company's "
    "sample_data.xlsx workbook (Departments, Employees, Projects, Tasks, "
    "Meetings, Weekly Updates, Activity Log sheets). Be concise, cite "
    "concrete numbers and names from the data, and say clearly when "
    "something isn't in the data rather than guessing or inventing figures."
)

MAX_HISTORY_TURNS = 6

_client = None


def _get_client():
    global _client
    if _client is None:
        api_key = os.environ.get("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError(
                "GEMINI_API_KEY is not set. Add it to your .env file, then restart the app."
            )
        _client = genai.Client(api_key=api_key)
    return _client


def _to_content(role, text):
    api_role = "model" if role == "assistant" else "user"
    return types.Content(role=api_role, parts=[types.Part.from_text(text=text)])


def answer_question(question, raw_data, history=None):
    client = _get_client()
    config = types.GenerateContentConfig(system_instruction=SYSTEM_INSTRUCTION)

    past_turns = (history or [])[-MAX_HISTORY_TURNS:]
    chat_history = [_to_content(t.get("role"), t.get("content", "")) for t in past_turns]

    chat = client.chats.create(model=MODEL_NAME, config=config, history=chat_history)

    context_json = json.dumps(raw_data, default=str, ensure_ascii=False)
    prompt = (
        "Current dashboard data (JSON, straight from sample_data.xlsx):\n"
        f"{context_json}\n\n"
        f"Question: {question}"
    )
    response = chat.send_message(prompt)
    return response.text
