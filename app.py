import os

from dotenv import load_dotenv
from flask import Flask, render_template, jsonify, request

from data_analysis import get_dashboard_data, load_workbook_data
import chatbot

load_dotenv()

app = Flask(__name__)

DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_data.xlsx")
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


@app.context_processor
def inject_asset_version():
    def asset_version(filename):
        try:
            return int(os.path.getmtime(os.path.join(STATIC_DIR, filename)))
        except OSError:
            return 0
    return {"asset_version": asset_version}


@app.route("/")
def dashboard():
    data = get_dashboard_data(DATA_FILE)
    return render_template("dashboard.html", data=data)


@app.route("/api/data")
def api_data():
    department = request.args.get("department") or None
    return jsonify(get_dashboard_data(DATA_FILE, department=department))


@app.route("/api/chat", methods=["POST"])
def api_chat():
    payload = request.get_json(silent=True) or {}
    question = (payload.get("message") or "").strip()
    history = payload.get("history") or []
    if not question:
        return jsonify({"error": "Message is empty."}), 400

    try:
        raw = load_workbook_data(DATA_FILE)
        reply = chatbot.answer_question(question, raw, history=history)
    except RuntimeError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Chat request failed: {e}"}), 502

    return jsonify({"reply": reply})


if __name__ == "__main__":
    app.run(debug=True)
