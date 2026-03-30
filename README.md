# AutoMind Inventory 🚗🔧

AutoMind Inventory is an AI-powered automotive parts inventory management system built with Flask, SQLite, JavaScript, and OpenAI API.

## 🚀 Live Demo
(Will be added after deployment)


## ✨ Features

- Full CRUD for inventory (add, edit, delete parts)
- Smart search by brand, model, year, and part name
- Damage-based part recommendations (front, rear, side, mechanical, etc.)
- AI-powered natural language search
- Intelligent query normalization (e.g. "front-end" → "front")
- Smart handling of vague queries like "front end parts"
- Helpful suggestions when no results are found
- Interactive UI with loading states and real-time feedback

## 🧠 AI Search Example

**User Input:**

need front end parts for BMW M3 2021

**System extracts:**
- Brand: BMW  
- Model: M3  
- Year: 2021  
- Damage: front  
- Part: front end parts  

**Then:**
- Normalizes values  
- Removes generic terms  
- Searches SQLite database  
- Returns best matches or suggestions  


## 🛠 Tech Stack

- Python
- Flask
- SQLite
- JavaScript
- HTML/CSS
- OpenAI API
- Gunicorn (for deployment)


## ⚙️ How It Works

1. User enters natural language query  
2. OpenAI converts it into structured data  
3. Backend normalizes:
   - damage types
   - part names  
4. Smart filtering logic avoids over-restricting results  
5. Returns:
   - matching parts  
   - or helpful suggestions  


## 

📌 Future Improvements
	•	PostgreSQL instead of SQLite
	•	User authentication
	•	Search history
	•	AI-based recommendations
	•	Price filtering and sorting

⸻

👤 Author

Aleksandr Korzhevskii