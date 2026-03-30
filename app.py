import os
import json
import sqlite3
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv
from openai import OpenAI

app = Flask(__name__)

load_dotenv()
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

DAMAGE_PART_KEYWORDS = {
    "front": ["bumper", "hood", "radiator", "headlight"],
    "rear": ["rear bumper", "trunk"],
    "side": ["door", "mirror", "fender"],
    "mechanical": ["engine", "radiator"],
    "hail": ["hood", "roof", "fender"]
}

DAMAGE_ALIASES = {
    "front": ["front", "front end", "frontend", "front-end", "nose damage"],
    "rear": ["rear", "rear end", "rear-end", "back damage", "back end"],
    "side": ["side", "side damage", "side impact", "sideswipe", "side-swipe"],
    "mechanical": ["mechanical", "engine", "motor", "cooling", "overheating"],
    "hail": ["hail", "hailstorm", "storm damage", "dents"]
}

GENERIC_PART_TERMS = {
    "part",
    "parts",
    "piece",
    "pieces",
    "component",
    "components",
    "assembly",
    "assemblies",
    "repair",
    "replacement",
    "replacements",
    "damage",
    "damaged",
    "front",
    "rear",
    "side",
    "end",
    "body",
    "kit",
    "section",
    "area"
}

DEMO_PARTS = [
    ("Front Bumper", "Body", "BMW", "M3", 2021, 850, 3),
    ("Left Headlight", "Lighting", "BMW", "M3", 2021, 620, 2),
    ("Radiator", "Cooling", "BMW", "M3", 2021, 290, 4),
    ("Rear Bumper", "Body", "Honda", "Civic", 2020, 310, 5),
    ("Side Mirror", "Body", "Honda", "Civic", 2020, 95, 6),
    ("Door Shell", "Body", "Honda", "Civic", 2020, 240, 2),
    ("Hood", "Body", "Lexus", "IS350", 2021, 540, 2),
    ("Engine Mount", "Mechanical", "Lexus", "IS350", 2021, 180, 4),
    ("Roof Panel", "Body", "Toyota", "Camry", 2022, 480, 1),
    ("Right Fender", "Body", "Toyota", "Camry", 2022, 210, 3)
]

def init_db():
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS parts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        part_name TEXT,
        category TEXT,
        brand TEXT,
        model TEXT,
        year INTEGER,
        price REAL,
        stock_quantity INTEGER
    )
    """)

    cursor.execute("SELECT COUNT(*) FROM parts")
    part_count = cursor.fetchone()[0]

    if part_count == 0:
        cursor.executemany("""
        INSERT INTO parts (part_name, category, brand, model, year, price, stock_quantity)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """, DEMO_PARTS)

    conn.commit()
    conn.close()


def normalize_text(value):
    return " ".join((value or "").strip().lower().replace("-", " ").replace("/", " ").split())


def normalize_damage(damage):
    normalized = normalize_text(damage)

    for canonical_damage, aliases in DAMAGE_ALIASES.items():
        if any(alias.replace("-", " ") in normalized for alias in aliases):
            return canonical_damage

    return normalized


def get_damage_keywords(damage):
    normalized_damage = normalize_damage(damage)
    return normalized_damage, DAMAGE_PART_KEYWORDS.get(normalized_damage, [])


def extract_part_search_info(part_name):
    normalized = normalize_text(part_name)
    compact = normalized.replace(" ", "")
    terms = [
        term for term in normalized.split()
        if term not in GENERIC_PART_TERMS and len(term) > 1
    ]

    return {
        "normalized": normalized,
        "compact": compact,
        "terms": terms,
        "is_generic": bool(normalized) and not terms
    }


def format_display_label(value):
    normalized = normalize_text(value)

    if not normalized:
        return ""

    if any(char.isdigit() for char in normalized) or len(normalized) <= 4:
        return normalized.upper()

    return " ".join(word.capitalize() for word in normalized.split())


def build_vehicle_label(brand, model, year):
    pieces = []

    if brand:
        pieces.append(format_display_label(brand))

    if model:
        pieces.append(format_display_label(model))

    if year:
        pieces.append(str(year))

    return " ".join(piece for piece in pieces if piece)


def build_ai_search_advice(parsed_query, damage_keywords, part_search_info):
    tips = []
    examples = []

    vehicle_label = build_vehicle_label(
        parsed_query.get("brand", ""),
        parsed_query.get("model", ""),
        parsed_query.get("year", "")
    )

    if part_search_info["is_generic"]:
        tips.append(
            f'The phrase "{part_search_info["normalized"]}" is broad. Try a specific part name.'
        )

    if parsed_query.get("year"):
        tips.append("Try removing the year to widen the search.")

    if damage_keywords:
        tip_parts = ", ".join(format_display_label(keyword) for keyword in damage_keywords[:3])
        tips.append(f"Try a specific part like {tip_parts}.")

        for keyword in damage_keywords[:3]:
            example_parts = [format_display_label(keyword), vehicle_label]
            example = " ".join(part for part in example_parts if part).strip()
            if example:
                examples.append(example)
    else:
        tips.append("Try a shorter query or a more specific part name.")

        fallback_examples = ["Front Bumper", "Headlight", "Radiator"]
        for example_part in fallback_examples:
            example_parts = [example_part, vehicle_label]
            examples.append(" ".join(part for part in example_parts if part).strip())

    if not vehicle_label:
        tips.append("Adding the brand, model, or year can help narrow the search.")

    unique_examples = []
    for example in examples:
        if example and example not in unique_examples:
            unique_examples.append(example)

    unique_tips = []
    for tip in tips:
        if tip and tip not in unique_tips:
            unique_tips.append(tip)

    return {
        "tips": unique_tips[:3],
        "examples": unique_examples[:3],
        "part_name_ignored": part_search_info["is_generic"]
    }


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/search", methods=["POST"])
def search():
    data = request.get_json()
    query = data.get("query", "").lower().strip()

    if not query:
        return jsonify([])

    words = query.split()

    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()

    cursor.execute("""
    SELECT part_name, category, brand, model, year, price, stock_quantity
    FROM parts
    """)

    rows = cursor.fetchall()
    conn.close()

    results = []
    for row in rows:
        searchable_text = f"{row[0]} {row[2]} {row[3]} {row[4]}".lower()

        if all(word in searchable_text for word in words):
            results.append({
                "part_name": row[0],
                "category": row[1],
                "brand": row[2],
                "model": row[3],
                "year": row[4],
                "price": row[5],
                "stock_quantity": row[6]
            })

    return jsonify(results)


@app.route("/recommend", methods=["POST"])
def recommend():
    data = request.get_json()
    car = data.get("car", "").strip()
    damage, keywords = get_damage_keywords(data.get("damage", ""))

    if not car or not damage:
        return jsonify([])

    car_words = car.split()

    brand = car_words[0] if len(car_words) > 0 else ""
    model = car_words[1] if len(car_words) > 1 else ""
    year = None

    for word in car_words:
        if word.isdigit() and len(word) == 4:
            year = int(word)

    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()

    results = []

    for keyword in keywords:
        if year:
            cursor.execute("""
            SELECT part_name, brand, model, year, price
            FROM parts
            WHERE LOWER(brand) = ?
              AND LOWER(model) = ?
              AND year = ?
              AND LOWER(part_name) LIKE ?
            """, (brand.lower(), model.lower(), year, f"%{keyword.lower()}%"))
        else:
            cursor.execute("""
            SELECT part_name, brand, model, year, price
            FROM parts
            WHERE LOWER(brand) = ?
              AND LOWER(model) = ?
              AND LOWER(part_name) LIKE ?
            """, (brand.lower(), model.lower(), f"%{keyword.lower()}%"))

        rows = cursor.fetchall()

        for row in rows:
            results.append({
                "name": f"{row[0]} {row[1]} {row[2]} {row[3]}",
                "price": row[4]
            })

    conn.close()
    return jsonify(results)


@app.route("/add-part", methods=["POST"])
def add_part():
    try:
        data = request.get_json()
        print("DATA:", data)

        part_name = data.get("part_name", "").strip()
        category = data.get("category", "").strip()
        brand = data.get("brand", "").strip()
        model = data.get("model", "").strip()
        year = data.get("year")
        price = data.get("price")
        stock_quantity = data.get("stock_quantity")

        conn = sqlite3.connect("database.db")
        cursor = conn.cursor()

        cursor.execute("""
        INSERT INTO parts (part_name, category, brand, model, year, price, stock_quantity)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (part_name, category, brand, model, year, price, stock_quantity))

        conn.commit()
        conn.close()

        return jsonify({"success": True, "message": "Part added successfully."})

    except Exception as e:
        print("ERROR:", e)
        return jsonify({"success": False, "message": "Server error"})


@app.route("/all-parts", methods=["GET"])
def get_all_parts():
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()

    cursor.execute("""
    SELECT id, part_name, category, brand, model, year, price, stock_quantity
    FROM parts
    ORDER BY id DESC
    """)

    rows = cursor.fetchall()
    conn.close()

    results = []
    for row in rows:
        results.append({
            "id": row[0],
            "part_name": row[1],
            "category": row[2],
            "brand": row[3],
            "model": row[4],
            "year": row[5],
            "price": row[6],
            "stock_quantity": row[7]
        })

    return jsonify(results)


@app.route("/delete-part/<int:part_id>", methods=["DELETE"])
def delete_part(part_id):
    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()

    cursor.execute("DELETE FROM parts WHERE id = ?", (part_id,))

    conn.commit()
    conn.close()

    return jsonify({"success": True})


@app.route("/update-part/<int:part_id>", methods=["PUT"])
def update_part(part_id):
    data = request.get_json()

    part_name = data.get("part_name", "").strip()
    category = data.get("category", "").strip()
    brand = data.get("brand", "").strip()
    model = data.get("model", "").strip()
    year = data.get("year")
    price = data.get("price")
    stock_quantity = data.get("stock_quantity")

    if not part_name or not category or not brand or not model or not year or not price or stock_quantity is None:
        return jsonify({"success": False, "message": "All fields are required."}), 400

    conn = sqlite3.connect("database.db")
    cursor = conn.cursor()

    cursor.execute("""
    UPDATE parts
    SET part_name = ?, category = ?, brand = ?, model = ?, year = ?, price = ?, stock_quantity = ?
    WHERE id = ?
    """, (part_name, category, brand, model, year, price, stock_quantity, part_id))

    conn.commit()
    conn.close()

    return jsonify({"success": True, "message": "Part updated successfully."})


@app.route("/ai-search", methods=["POST"])
def ai_search():
    data = request.get_json()
    user_query = data.get("query", "").strip()

    if not user_query:
        return jsonify({"success": False, "message": "Query is required."}), 400

    try:
        response = client.responses.create(
            model="gpt-5.4-mini",
            input=f"""
You are an automotive inventory assistant.

Extract structured search information from this user request:
"{user_query}"

Return ONLY valid JSON in this format:
{{
  "brand": "",
  "model": "",
  "year": "",
  "damage": "",
  "part_name": ""
}}

Rules:
- If a value is unknown, use an empty string.
- Keep part_name short and normalized.
- Do not include explanations.
"""
        )

        parsed = json.loads(response.output_text.strip())

        brand = normalize_text(parsed.get("brand", ""))
        model = normalize_text(parsed.get("model", ""))
        year = str(parsed.get("year", "")).strip()
        damage, damage_keywords = get_damage_keywords(parsed.get("damage", ""))
        part_search_info = extract_part_search_info(parsed.get("part_name", ""))
        part_name = part_search_info["normalized"]
        parsed["damage"] = damage
        parsed["part_name"] = part_name

        conn = sqlite3.connect("database.db")
        cursor = conn.cursor()

        cursor.execute("""
        SELECT id, part_name, category, brand, model, year, price, stock_quantity
        FROM parts
        """)

        rows = cursor.fetchall()
        conn.close()

        results = []

        for row in rows:
            db_part_name = normalize_text(row[1])
            db_part_name_compact = db_part_name.replace(" ", "")
            db_brand = normalize_text(row[3])
            db_model = normalize_text(row[4])
            db_year = str(row[5])

            brand_match = not brand or brand in db_brand
            model_match = not model or model in db_model
            year_match = not year or year == db_year

            if not part_name or part_search_info["is_generic"]:
                part_match = True
            else:
                exact_part_match = (
                    part_name in db_part_name
                    or part_search_info["compact"] in db_part_name_compact
                )
                keyword_part_match = all(
                    term in db_part_name or term in db_part_name_compact
                    for term in part_search_info["terms"]
                )
                part_match = exact_part_match or keyword_part_match

            damage_match = True
            if damage_keywords:
                damage_match = any(keyword in db_part_name for keyword in damage_keywords)

            if brand_match and model_match and year_match and part_match and damage_match:
                results.append({
                    "id": row[0],
                    "part_name": row[1],
                    "category": row[2],
                    "brand": row[3],
                    "model": row[4],
                    "year": row[5],
                    "price": row[6],
                    "stock_quantity": row[7]
                })

        return jsonify({
            "success": True,
            "parsed_query": parsed,
            "results": results,
            "search_advice": build_ai_search_advice(parsed, damage_keywords, part_search_info)
        })

    except Exception as e:
        return jsonify({
            "success": False,
            "message": str(e)
        }), 500


init_db()

if __name__ == "__main__":
    app.run(debug=True)